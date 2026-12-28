import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { safeNext, supabaseConfig, supabaseServer } from "@/lib/app/auth";

/**
 * POST-only token verification for magic links, paired with GET /auth/callback/page.tsx.
 * Prevents corporate email link scanners from pre-consuming single-use tokens on GET.
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const origin = url.origin;

  // Reject cross-site POST attempts (login CSRF protection).
  const reqOrigin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (reqOrigin && host) {
    try {
      if (new URL(reqOrigin).host !== host) {
        return NextResponse.json({ error: "Cross-site request refused." }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
    }
  }

  let fd: FormData;
  try {
    fd = await request.formData();
  } catch {
    return NextResponse.redirect(new URL("/signin?error=link", origin), 303);
  }
  const str = (k: string) => {
    const v = fd.get(k);
    return typeof v === "string" ? v.trim() : "";
  };
  const next = safeNext(str("next"));
  const tokenHash = str("token_hash");
  const type = (str("type") || "email") as EmailOtpType;
  const code = str("code");

  if (!supabaseConfig()) {
    return NextResponse.redirect(new URL("/signin?error=link", origin), 303);
  }

  const supabase = await supabaseServer();
  let ok = false;
  if (tokenHash && type) ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;
  else if (code) ok = !(await supabase.auth.exchangeCodeForSession(code)).error;

  return NextResponse.redirect(
    new URL(ok ? next : `/signin?error=link&next=${encodeURIComponent(next)}`, origin),
    303
  );
}

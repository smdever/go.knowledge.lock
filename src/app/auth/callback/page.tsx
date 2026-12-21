import type { Metadata } from "next";
import Link from "next/link";
import { PublicShell } from "@/components/app/AppShell";
import { safeNext } from "@/lib/app/auth";

export const metadata: Metadata = { title: "Confirm sign-in | Knowledge Lock" };

/**
 * Scanner-proof magic-link landing page.
 * Corporate email security gateways (Microsoft Defender Safe Links, Mimecast, Proofpoint)
 * automatically GET links in incoming emails to inspect them. Because this GET page never consumes
 * the one-time token — only the human-clicked POST form below does — scanners cannot burn the link.
 */
export default async function AuthCallbackPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  let nextParam = sp.next;
  if (!nextParam && sp.redirect_to) {
    try {
      nextParam = new URL(sp.redirect_to).searchParams.get("next") ?? undefined;
    } catch {
      nextParam = undefined;
    }
  }
  const next = safeNext(nextParam);
  const tokenHash = sp.token_hash ?? "";
  const type = sp.type ?? "email";
  const code = sp.code ?? "";
  const hasToken = Boolean((tokenHash && type) || code);

  if (!hasToken) {
    return (
      <PublicShell>
        <h1 className="text-2xl font-semibold tracking-tight">Invalid sign-in link</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink/75">
          This sign-in link is incomplete or has expired. Request a new link or enter your 6-digit code instead.
        </p>
        <Link
          href={`/signin?next=${encodeURIComponent(next)}`}
          className="mt-6 inline-flex rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-hover"
        >
          Back to sign in
        </Link>
      </PublicShell>
    );
  }

  return (
    <PublicShell>
      <p className="text-sm font-semibold text-accent">Email verified</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">Continue to Knowledge Lock</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-ink/75">
        Confirm below to finish signing in. This extra click stops automated corporate email scanners from expiring your
        sign-in link before you open it.
      </p>
      <form method="POST" action="/auth/callback/verify" className="mt-6">
        {tokenHash ? <input type="hidden" name="token_hash" value={tokenHash} /> : null}
        {type ? <input type="hidden" name="type" value={type} /> : null}
        {code ? <input type="hidden" name="code" value={code} /> : null}
        <input type="hidden" name="next" value={next} />
        <button
          type="submit"
          className="inline-flex w-full items-center justify-center rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent transition hover:bg-accent-hover"
        >
          Continue to Knowledge Lock
        </button>
      </form>
    </PublicShell>
  );
}

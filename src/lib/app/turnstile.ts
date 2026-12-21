import { AppError } from "./orgs";

/**
 * Cloudflare Turnstile server-side human verification.
 * When TURNSTILE_SECRET_KEY is unset (local development), verification is skipped gracefully.
 */

export function turnstileSiteKey(): string {
  return (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || process.env.TURNSTILE_SITE_KEY || "").trim();
}

export function turnstileEnabled(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET_KEY?.trim() && turnstileSiteKey());
}

export async function verifyTurnstile(tokenRaw: unknown, ip: string): Promise<void> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) {
    if (process.env.VERCEL === "1" && process.env.KL_MODE === "app") {
      console.warn("[knowledge-lock] TURNSTILE_SECRET_KEY is not set in production");
    }
    return;
  }
  const token = typeof tokenRaw === "string" ? tokenRaw.trim() : "";
  if (!token) {
    throw new AppError("Please complete the human verification check and try again.");
  }
  const body = new URLSearchParams({ secret, response: token });
  if (ip && ip !== "local") body.set("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json().catch(() => ({}))) as { success?: boolean; "error-codes"?: string[] };
    if (!res.ok || !data.success) {
      console.warn("[knowledge-lock] turnstile failed", data["error-codes"] ?? res.status);
      throw new AppError("Human verification expired or failed. Please try again.");
    }
  } catch (err) {
    if (err instanceof AppError) throw err;
    console.error("[knowledge-lock] turnstile network error", (err as Error).message);
    throw new AppError("Couldn't reach the verification service. Please try again in a moment.", 503);
  }
}

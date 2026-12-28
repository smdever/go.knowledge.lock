/**
 * Only allow redirects back into the product. Returns a same-origin path (with its query and hash),
 * or the fallback.
 *
 * Browsers treat `\` like `/` and drop tabs and newlines inside URLs, so `/\evil.com` or `/<tab>/evil.com`
 * would leave the site even though they start with a single `/`. The value is resolved against a dummy
 * origin and kept only if it stays on that origin.
 */
export function safeNext(next: unknown, fallback = "/app"): string {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//")) return fallback;
  // Backslashes and control characters (tab, newline and the rest) have no place in our own paths.
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return fallback;
  const base = "https://knowledge-lock.invalid";
  let url: URL;
  try {
    url = new URL(next, base);
  } catch {
    return fallback;
  }
  if (url.origin !== base) return fallback;
  const path = `${url.pathname}${url.search}${url.hash}`;
  return path.startsWith("/") && !path.startsWith("//") ? path : fallback;
}

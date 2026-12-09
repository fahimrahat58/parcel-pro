/**
 * Returns a safe in-app path for post-login navigation. Rejects absolute URLs,
 * protocol-relative URLs, and backslash-prefixed paths to avoid open redirects.
 */
export function safeNextPath(
  next: string | null | undefined,
  fallback: string,
): string {
  if (!next) return fallback;
  if (!next.startsWith("/")) return fallback;
  if (next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

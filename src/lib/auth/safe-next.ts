const DUMMY_ORIGIN = "http://safe-next.invalid";

/**
 * Returns `value` as a normalised same-origin path (path + search + hash), or
 * `fallback` if it could navigate anywhere else.
 */
export function safeNext(value: unknown, fallback = "/"): string {
  if (typeof value !== "string" || !value.startsWith("/")) return fallback;
  // URL parsers strip tabs and newlines, so "/\t/evil.com" becomes "//evil.com".
  if (/\p{Cc}/u.test(value)) return fallback;

  let url: URL;
  try {
    url = new URL(value, DUMMY_ORIGIN);
  } catch {
    return fallback;
  }
  if (url.origin !== DUMMY_ORIGIN) return fallback;
  // Dot segments can normalise to a protocol-relative path: "/.//evil.com".
  if (url.pathname.startsWith("//")) return fallback;

  return url.pathname + url.search + url.hash;
}

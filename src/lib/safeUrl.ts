/**
 * Links and images whose address came from someone else's data.
 *
 * Aircraft photos come from a crowd-sourced database. An address there could
 * be a `javascript:` or `data:` one, by mistake or because someone tampered
 * with it, so addresses are only used when they are plainly web addresses,
 * and dropped otherwise.
 */

/**
 * The address as a normalised http(s) URL, or null when it is anything else.
 *
 * `upgrade` turns plain http into https, as browsers do for images on a
 * secure page anyway, so an image is never fetched in the clear.
 */
export function safeWebUrl(value: string | null | undefined, { upgrade = false } = {}): string | null {
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol === 'https:') return url.href;
  if (url.protocol !== 'http:') return null;
  if (upgrade) url.protocol = 'https:';
  return url.href;
}

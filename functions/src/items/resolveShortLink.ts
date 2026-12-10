import { config } from '@mimmo/shared/config';
import { isTikTokShortLink, normaliseUrl } from '@mimmo/shared/url/normalise';

const CANONICAL_VIDEO = /^https:\/\/tiktok\.com\/@[^/]+\/video\/\d+$/;

/**
 * Follows a vm./vt.tiktok.com short link to the full video link with a HEAD
 * request (nothing is downloaded, TDD §6.3). Any failure keeps the short link.
 */
export async function resolveShortLink(
  normalized: string,
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  if (!isTikTokShortLink(normalized)) return normalized;
  try {
    const res = await fetchFn(normalized, {
      method: 'HEAD',
      redirect: 'follow',
      signal: AbortSignal.timeout(config.shortLinkTimeoutMs),
    });
    const resolved = normaliseUrl(res.url);
    // Login pages, captchas and the home page would make unrelated saves look like duplicates.
    return resolved && CANONICAL_VIDEO.test(resolved) ? resolved : normalized;
  } catch {
    return normalized;
  }
}

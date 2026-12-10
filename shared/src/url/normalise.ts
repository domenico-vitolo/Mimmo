/** URL normalisation (TDD §6.3). Pure: TikTok short links are resolved in functions. */

const TRACKING = new Set([
  'igsh',
  'igshid',
  'si',
  'fbclid',
  'gclid',
  'ref',
  'feature',
  '_r',
  '_t',
  'is_from_webapp',
  'sender_device',
]);

const INSTAGRAM_KINDS: Record<string, 'reel' | 'p'> = {
  reel: 'reel',
  reels: 'reel',
  tv: 'reel',
  p: 'p',
};

/** Parses a link typed or pasted by the owner; adds https:// when missing. */
function parse(input: string): URL | null {
  const raw = input.trim();
  if (!raw || /\s/.test(raw)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname.includes('.') || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

function segments(url: URL): string[] {
  return url.pathname.split('/').filter(Boolean);
}

function instagram(url: URL): string | null {
  const parts = segments(url);
  // Also handles instagram.com/{user}/reel/{code}
  const i = parts.findIndex((p) => Object.hasOwn(INSTAGRAM_KINDS, p.toLowerCase()));
  const code = i >= 0 ? parts[i + 1] : undefined;
  if (i < 0 || !code) return null;
  return `https://instagram.com/${INSTAGRAM_KINDS[parts[i]!.toLowerCase()]}/${code}`;
}

function tiktok(url: URL): string | null {
  const [user, video, id] = segments(url);
  if (user?.startsWith('@') && video === 'video' && id) {
    return `https://tiktok.com/${user}/video/${id}`;
  }
  return null;
}

function youtube(url: URL, host: string): string | null {
  const parts = segments(url);
  let id: string | null | undefined;
  if (host === 'youtu.be') id = parts[0];
  else if (parts[0] === 'watch') id = url.searchParams.get('v');
  else if (parts[0] && ['shorts', 'live', 'embed'].includes(parts[0])) id = parts[1];
  return id ? `https://youtube.com/watch?v=${id}` : null;
}

/** Returns the canonical form of a link, or null when it isn't a web link. */
export function normaliseUrl(input: string): string | null {
  const url = parse(input);
  if (!url) return null;

  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');
  url.hostname = host;
  url.hash = '';

  for (const key of [...url.searchParams.keys()]) {
    if (key.toLowerCase().startsWith('utm_') || TRACKING.has(key.toLowerCase())) {
      url.searchParams.delete(key);
    }
  }

  const canonical =
    (host === 'instagram.com' && instagram(url)) ||
    (host === 'tiktok.com' && tiktok(url)) ||
    ((host === 'youtube.com' || host === 'youtu.be') && youtube(url, host)) ||
    url.toString();

  return canonical.replace(/\/+(?=$|\?)/, '');
}

/** True for vm.tiktok.com / vt.tiktok.com links, which need a redirect lookup. */
export function isTikTokShortLink(normalized: string): boolean {
  try {
    return /^(vm|vt)\.tiktok\.com$/.test(new URL(normalized).hostname);
  } catch {
    return false;
  }
}

// Full links, www. links, and bare Instagram/TikTok/YouTube links (pasted without https://).
const LINK_IN_TEXT =
  /(?:\bhttps?:\/\/|\bwww\.|(?<![\w./@-])(?:(?:m|vm|vt)\.)?(?:instagram\.com|tiktok\.com|youtube\.com|youtu\.be)\/)[^\s<>"']+/gi;

/** Finds the links in a piece of text, as written (trailing punctuation dropped). */
export function findLinks(text: string): string[] {
  return (text.match(LINK_IN_TEXT) ?? []).map((l) => l.replace(/[).,;:!?»”’]+$/, ''));
}

import type { ItemType } from '../types/item';
import { findLinks, normaliseUrl } from '../url/normalise';

/** Type of a single normalised link (TDD §6.4). */
export function linkType(normalized: string): ItemType {
  const url = new URL(normalized);
  const host = url.hostname;
  if (host === 'instagram.com') {
    if (url.pathname.startsWith('/reel/')) return 'instagram_reel';
    if (url.pathname.startsWith('/p/')) return 'instagram_post';
    return 'link';
  }
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) return 'tiktok';
  if (host === 'youtube.com' && url.pathname === '/watch') return 'youtube';
  return 'link';
}

/** Types that need text or screenshots before the AI can use them (FR-1a). */
const NEEDS_TEXT: ReadonlySet<ItemType> = new Set(['instagram_reel', 'instagram_post', 'tiktok']);

export type FileKind = 'image' | 'pdf';

export interface DetectInput {
  text: string;
  /**
   * The Shortcut's shared link, sent apart from `text` (the clipboard, TDD §11).
   * When it is exactly one link, it is the item's link and `text` is only the owner's words.
   */
  url?: string;
  fileKinds: FileKind[];
}

export type Detected =
  | {
      ok: true;
      type: ItemType;
      /** The one link of the save, as written and normalised. */
      sourceUrl?: string;
      normalizedUrl?: string;
      /** Notes only: the text, verbatim. */
      noteText?: string;
      /** Text that came with a link or files, without the link itself. */
      ownerText?: string;
      needsContent: boolean;
    }
  | { ok: false; message: string };

/** The shared `url` field, when it is one link and nothing else. */
function sharedLink(url: string | undefined): { sourceUrl: string; normalizedUrl: string } | null {
  const trimmed = url?.trim() ?? '';
  const links = findLinks(trimmed);
  if (links.length !== 1 || links[0] !== trimmed) return null;
  const normalizedUrl = normaliseUrl(trimmed);
  return normalizedUrl ? { sourceUrl: trimmed, normalizedUrl } : null;
}

/**
 * A link shared from an app, with the clipboard as `text` (FR-1a). The clipboard
 * counts as content only if it holds words: the same link again, another stale
 * link, or nothing at all leave a reel or TikTok as `needs_content`.
 */
function detectSharedLink(
  link: { sourceUrl: string; normalizedUrl: string },
  text: string,
): Detected {
  const trimmed = text.trim();
  const words = findLinks(trimmed)
    .reduce((t, l) => t.replace(l, ''), trimmed)
    .trim();
  const ownerText = words
    ? findLinks(trimmed)
        .filter((l) => normaliseUrl(l) === link.normalizedUrl)
        .reduce((t, l) => t.replace(l, ''), trimmed)
        .trim()
    : '';
  const type = linkType(link.normalizedUrl);
  return {
    ok: true,
    type,
    ...link,
    needsContent: NEEDS_TEXT.has(type) && !ownerText,
    ...(ownerText ? { ownerText } : {}),
  };
}

/**
 * Decides what a save is (TDD §6.4). The caller resolves TikTok short links
 * before saving and checks file limits.
 */
export function detect(input: DetectInput): Detected {
  const { fileKinds } = input;
  const shared = sharedLink(input.url);
  if (shared && fileKinds.length === 0) return detectSharedLink(shared, input.text);
  // Anything else in `url` is treated as if it had been typed before the text.
  const text = [input.url?.trim(), input.text].filter(Boolean).join('\n');
  const trimmed = text.trim();
  const links = findLinks(trimmed);
  // The same link pasted twice still counts as one link.
  const distinct = new Set(links.map((l) => normaliseUrl(l) ?? l));
  const single = distinct.size === 1 ? links[0]! : null;
  const normalizedUrl = single ? normaliseUrl(single) : null;
  const rest = single ? links.reduce((t, l) => t.replace(l, ''), trimmed).trim() : trimmed;
  const withText = (o: { ownerText?: string }) => (rest ? { ...o, ownerText: rest } : o);

  if (fileKinds.length > 0) {
    const pdfs = fileKinds.filter((k) => k === 'pdf').length;
    if (pdfs > 0 && fileKinds.length > 1) {
      return { ok: false, message: 'Save one PDF at a time' };
    }
    if (pdfs === 1) {
      // Like photos: any text, links included, is the owner's text.
      return trimmed
        ? { ok: true, type: 'pdf', ownerText: trimmed, needsContent: false }
        : { ok: true, type: 'pdf', needsContent: false };
    }
    const type = normalizedUrl ? linkType(normalizedUrl) : null;
    if (normalizedUrl && single && (type === 'instagram_reel' || type === 'instagram_post')) {
      return {
        ok: true,
        type,
        sourceUrl: single,
        normalizedUrl,
        needsContent: false,
        ...withText({}),
      };
    }
    // Photos: any text (links included) is kept as the owner's text.
    return trimmed
      ? { ok: true, type: 'image', ownerText: trimmed, needsContent: false }
      : { ok: true, type: 'image', needsContent: false };
  }

  if (normalizedUrl && single) {
    const type = linkType(normalizedUrl);
    return {
      ok: true,
      type,
      sourceUrl: single,
      normalizedUrl,
      needsContent: NEEDS_TEXT.has(type) && !rest,
      ...withText({}),
    };
  }

  if (!trimmed) {
    return { ok: false, message: 'Write something or attach a file' };
  }
  return { ok: true, type: 'note', noteText: text, needsContent: false };
}

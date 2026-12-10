import { config } from '@mimmo/shared/config';

/** What a web page gave (TDD §7.1 link row). */
export interface Page {
  finalUrl: string;
  title?: string;
  siteName?: string;
  description?: string;
  /** Main text found by Readability; empty when it found none. */
  text: string;
}

export type ReadPage = (url: string) => Promise<Page>;

/** The page couldn't be fetched or isn't a web page. */
export class PageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PageError';
  }
}

const tidy = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim() || undefined;

/** Readability's text with paragraphs kept, other whitespace collapsed. */
const tidyText = (s: string) =>
  s
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n');

async function readCapped(res: Response, max: number): Promise<Uint8Array> {
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      break; // keep what fits: the start of a page is what matters
    }
    chunks.push(value);
  }
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

/** Charset from the header, else from `<meta charset>` near the top of the page, else UTF-8. */
function decode(bytes: Uint8Array, contentType: string): string {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 2048));
  const charset =
    /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ??
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ??
    'utf-8';
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

/** Title, description and main text from HTML (Readability, og: tags as fallback). */
export async function parsePage(html: string, finalUrl: string): Promise<Page> {
  // Loaded only here, so other functions (capture, ingest) don't pay jsdom's cold start.
  const [{ JSDOM, VirtualConsole }, { Readability }] = await Promise.all([
    import('jsdom'),
    import('@mozilla/readability'),
  ]);
  const dom = new JSDOM(html, { url: finalUrl, virtualConsole: new VirtualConsole() });
  const doc = dom.window.document;
  const meta = (sel: string) => tidy(doc.querySelector(sel)?.getAttribute('content'));
  const ogTitle = meta('meta[property="og:title"]') ?? meta('meta[name="twitter:title"]');
  const description =
    meta('meta[property="og:description"]') ??
    meta('meta[name="description"]') ??
    meta('meta[name="twitter:description"]');
  const siteName = meta('meta[property="og:site_name"]');
  const docTitle = tidy(doc.title);

  let article: { title?: string | null; textContent?: string | null } | null = null;
  try {
    article = new Readability(doc).parse();
  } catch {
    article = null;
  }
  const text = tidyText(article?.textContent ?? '');
  dom.window.close();
  return {
    finalUrl,
    title: ogTitle ?? tidy(article?.title) ?? docTitle,
    ...(siteName ? { siteName } : {}),
    ...(description ? { description } : {}),
    text: text.length >= config.minArticleChars ? text : '',
  };
}

/** Fetches a page server-side: 10 s timeout, 5 MB cap, HTML only (TDD §7.1). */
export const readPage: ReadPage = async (url) => {
  if (!/^https?:\/\//i.test(url)) throw new PageError('Not a web link');
  let res: Response;
  try {
    res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(config.pageTimeoutMs),
      headers: {
        'user-agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
        accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        'accept-language': 'en,it;q=0.8',
      },
    });
  } catch (err) {
    throw new PageError(`Couldn’t reach the page (${(err as Error).name})`);
  }
  if (!res.ok) throw new PageError(`The page answered ${res.status}`);
  const type = res.headers.get('content-type') ?? '';
  if (type && !/html|xml/i.test(type)) throw new PageError('That link isn’t a web page');
  const html = decode(await readCapped(res, config.pageMaxBytes), type);
  return parsePage(html, res.url || url);
};

/** Google's share links land on a google.com page in a server fetch (M3 gotcha): not the article. */
export function isGoogleLanding(finalUrl: string): boolean {
  try {
    const host = new URL(finalUrl).hostname.toLowerCase();
    return host === 'share.google' || /(^|\.)google\.[a-z.]+$/.test(host);
  } catch {
    return false;
  }
}

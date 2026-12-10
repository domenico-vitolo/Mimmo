import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { logger } from 'firebase-functions';
import { config } from '@mimmo/shared/config';
import { ProcessError } from '../processError';
import { thumbnail } from './images';

/** What is read from a PDF locally, without any AI quota (TDD §7.1). */
export interface PdfInfo {
  /** Text layer, up to `maxTextChars`. */
  text: string;
  pages: number;
  title?: string;
  author?: string;
  subject?: string;
  /** No real text layer: a scan, sent to Gemini as a file. */
  scanned: boolean;
  /** First page as a 400 px JPEG; absent if it couldn't be drawn. */
  thumb?: Buffer;
}

type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
let pdfjs: Promise<PdfJs> | undefined;
// Loaded on first use: pdf.js is large and only PDF items need it.
const loadPdfJs = () => (pdfjs ??= import('pdfjs-dist/legacy/build/pdf.mjs'));

/**
 * pdf.js's font and character-map files: without them, PDFs that don't embed their
 * fonts draw blank and CJK text layers read as empty (taken for a scan).
 */
let assets: { cMapUrl: string; standardFontDataUrl: string } | undefined;
function pdfAssets() {
  if (!assets) {
    const root = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
    assets = {
      cMapUrl: join(root, 'cmaps') + '/',
      standardFontDataUrl: join(root, 'standard_fonts') + '/',
    };
  }
  return assets;
}

const clean = (s: unknown) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '');

/** Text of each page until `maxTextChars` is reached. */
async function readText(doc: Awaited<ReturnType<PdfJs['getDocument']>['promise']>) {
  const pages: string[] = [];
  let total = 0;
  for (let n = 1; n <= doc.numPages && total < config.maxTextChars; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    const text = content.items
      .map((i) => ('str' in i ? i.str + (i.hasEOL ? '\n' : ' ') : ''))
      .join('')
      .replace(/[ \t]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .trim();
    pages.push(text);
    total += text.length;
    page.cleanup();
  }
  return { text: pages.join('\n\n').slice(0, config.maxTextChars), read: pages.length };
}

async function firstPageThumb(
  doc: Awaited<ReturnType<PdfJs['getDocument']>['promise']>,
): Promise<Buffer | undefined> {
  try {
    const { createCanvas } = await import('@napi-rs/canvas');
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    // Draw at twice the thumbnail size, then let sharp shrink it (sharper text).
    const scale = (config.thumbPx * 2) / Math.max(base.width, base.height);
    const viewport = page.getViewport({ scale });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas: canvas as never, canvasContext: ctx as never, viewport }).promise;
    return await thumbnail(await canvas.encode('png'), 'image/png');
  } catch (err) {
    // The item still gets processed, just without a thumbnail.
    logger.warn('PDF first page could not be drawn', { error: String(err) });
    return undefined;
  }
}

/** Reads a PDF's text layer, metadata and first page (TDD §7.1). */
export async function readPdf(data: Buffer): Promise<PdfInfo> {
  const { getDocument } = await loadPdfJs();
  const task = getDocument({
    data: new Uint8Array(data),
    ...pdfAssets(),
    cMapPacked: true,
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  });
  let doc;
  try {
    doc = await task.promise;
  } catch (err) {
    const locked = (err as Error)?.name === 'PasswordException';
    throw new ProcessError(locked ? 'This PDF is password-protected' : 'Couldn’t read this PDF', {
      final: true,
    });
  }
  try {
    const { info } = (await doc.getMetadata().catch(() => ({ info: {} }))) as {
      info: Record<string, unknown>;
    };
    const { text, read } = await readText(doc);
    const letters = text.replace(/\s/g, '').length;
    const thumb = await firstPageThumb(doc);
    const title = clean(info.Title);
    const author = clean(info.Author);
    const subject = clean(info.Subject);
    return {
      text,
      pages: doc.numPages,
      ...(title ? { title } : {}),
      ...(author ? { author } : {}),
      ...(subject ? { subject } : {}),
      scanned: letters < config.minPdfCharsPerPage * Math.max(1, read),
      ...(thumb ? { thumb } : {}),
    };
  } finally {
    await task.destroy();
  }
}

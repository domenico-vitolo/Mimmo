import { config } from '@mimmo/shared/config';
import type { ItemCard, ItemFile, ItemType } from '@mimmo/shared/types/item';
import { bucket } from '../../lib/admin';
import type { Gemini, GeminiPart } from '../../lib/gemini';
import { photoOutputs } from '../media/images';
import { readPdf, type PdfInfo } from '../media/pdf';
import { ProcessError } from '../processError';

/** Storage access for processing; the default is the project bucket, tests may swap it. */
export interface FileStore {
  read(path: string): Promise<Buffer>;
  write(path: string, data: Buffer, mime: string): Promise<void>;
}

export const bucketStore: FileStore = {
  async read(path) {
    try {
      const [data] = await bucket().file(path).download();
      return data;
    } catch (err) {
      if ((err as { code?: number }).code === 404) {
        throw new ProcessError('A file of this item is missing', { final: true });
      }
      throw err;
    }
  },
  async write(path, data, mime) {
    await bucket().file(path).save(data, { contentType: mime, resumable: false });
  },
};

/** Types whose row shows a thumbnail (MASTER §3.3: photos, PDF first page, YouTube). */
const THUMB_TYPES: ReadonlySet<ItemType> = new Set(['image', 'instagram_post', 'pdf', 'youtube']);
export const showsThumb = (type: ItemType) => THUMB_TYPES.has(type);

export const thumbPath = (itemId: string) => `items/${itemId}/thumb.jpg`;

/** What an item's files give the generation call. */
export interface FileInput {
  /** Photos and scanned PDFs for the model, in file order. */
  parts: GeminiPart[];
  /** Labelled text sections (PDF text layers and metadata) for the item block. */
  sections: { label: string; text: string }[];
  /** PDF text layers, for `extractedText` and the embedding. */
  pdfText: string;
  hasImages: boolean;
  hasScan: boolean;
  /** 400 px JPEG for thumb.jpg (first photo, else first PDF page). */
  thumb?: Buffer;
  /** HEIC files stored again as JPEG: old path → new file entry (TDD §6.2). */
  converted: Map<string, ItemFile>;
  /** Page counts by file path, written onto the card's file entries. */
  pages: Map<string, number>;
}

function pdfSections(info: PdfInfo, n: number, many: boolean, withText: boolean) {
  const tag = many ? ` ${n}` : '';
  return [
    { label: `PDF${tag} title (from its metadata)`, text: info.title ?? '' },
    { label: `PDF${tag} author (from its metadata)`, text: info.author ?? '' },
    { label: `PDF${tag} subject (from its metadata)`, text: info.subject ?? '' },
    { label: `PDF${tag} pages`, text: String(info.pages) },
    {
      label: `PDF${tag} text${info.text.length > config.generationInputChars ? ' (beginning)' : ''}`,
      text: info.scanned || !withText ? '' : info.text.slice(0, config.generationInputChars),
    },
  ];
}

/** A scanned PDF goes inline under 15 MB, otherwise through the Files API (TDD §7.1). */
async function scanPart(data: Buffer, file: ItemFile, gemini: Gemini): Promise<GeminiPart> {
  if (data.length <= config.inlinePdfMaxBytes) {
    return { inlineData: { mimeType: 'application/pdf', data: data.toString('base64') } };
  }
  const up = await gemini.uploadFile(data, 'application/pdf', file.name || 'document.pdf');
  return { fileData: { fileUri: up.uri, mimeType: up.mimeType } };
}

/**
 * Reads every file of the item (TDD §7.1): photos → upright JPEG ≤ 1600 px for the
 * model; PDFs → text layer locally, or the file itself when it's a scan. Makes the
 * thumbnail and the JPEG copies of HEIC photos. `ownerText`: the owner corrected the
 * extracted text (M6), so PDF text layers are left out (the corrected text replaces them).
 */
export async function prepareFiles(
  itemId: string,
  card: Pick<ItemCard, 'type' | 'files'>,
  deps: { gemini: Gemini; files: FileStore },
  opts: { ownerText?: boolean } = {},
): Promise<FileInput> {
  const out: FileInput = {
    parts: [],
    sections: [],
    pdfText: '',
    hasImages: false,
    hasScan: false,
    converted: new Map(),
    pages: new Map(),
  };
  const wantThumb = showsThumb(card.type);
  const pdfCount = card.files.filter((f) => f.kind === 'pdf').length;
  const pdfTexts: string[] = [];
  let pdfN = 0;

  for (const file of card.files) {
    const data = await deps.files.read(file.path);
    if (file.kind === 'image') {
      out.hasImages = true;
      const photo = await photoOutputs(data, file.mime, { thumb: wantThumb && !out.thumb });
      out.parts.push({
        inlineData: { mimeType: 'image/jpeg', data: photo.model.toString('base64') },
      });
      if (photo.thumb) out.thumb = photo.thumb;
      if (photo.copy) {
        const jpg = photo.copy;
        const path = file.path.replace(/\.[^./]+$/, '') + '.jpg';
        await deps.files.write(path, jpg.data, 'image/jpeg');
        out.converted.set(file.path, {
          ...file,
          path,
          mime: 'image/jpeg',
          size: jpg.data.length,
          name: file.name.replace(/\.(heic|heif)$/i, '') + '.jpg',
          width: jpg.width,
          height: jpg.height,
        });
      }
      continue;
    }
    pdfN++;
    const info = await readPdf(data);
    out.pages.set(file.path, info.pages);
    out.sections.push(...pdfSections(info, pdfN, pdfCount > 1, !opts.ownerText));
    if (info.scanned) {
      out.hasScan = true;
      out.parts.push(await scanPart(data, file, deps.gemini));
    } else if (!opts.ownerText) {
      pdfTexts.push(info.text);
    }
    if (wantThumb && !out.thumb && info.thumb) out.thumb = info.thumb;
  }
  out.pdfText = pdfTexts.join('\n\n').slice(0, config.maxTextChars);
  return out;
}

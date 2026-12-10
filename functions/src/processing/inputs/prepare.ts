import { config } from '@mimmo/shared/config';
import type { ItemCard, ItemContent, ItemFile, ItemType } from '@mimmo/shared/types/item';
import type { Gemini } from '../../lib/gemini';
import { ProcessError } from '../processError';
import { itemBlock, type MediaInput } from '../prompt';
import { bucketStore, prepareFiles, type FileInput, type FileStore } from './files';
import { isGoogleLanding, PageError, readPage as defaultReadPage, type ReadPage } from './readPage';
import { videoUrl, youtubeId, youtubeThumb } from './youtube';

/** Input ready for the generation call, or a sign the owner must add text. */
export type Prepared =
  | {
      status: 'ok';
      /** The item block of the prompt. */
      item: string;
      /** Photos, PDFs, video, and what `extractedText` must hold. */
      media: MediaInput;
      /** The main text known before the AI, for the embedding (TDD §7.4). */
      mainText: string;
      /** Text read locally to store as `extractedText` (links: the article; PDFs: the text layer). */
      extractedText?: string;
      /** Store the model's `extractedText` too (not for notes, reels, TikToks: they keep their own text). */
      keepModelText: boolean;
      /** Thumbnail: a JPEG to store as thumb.jpg, or a link (YouTube). */
      thumb?: { data: Buffer } | { url: string };
      /** HEIC files stored again as JPEG: old path → new file entry. */
      converted: Map<string, ItemFile>;
      /** Page counts of PDFs by path. */
      pages: Map<string, number>;
    }
  | { status: 'needs_content' };

export interface PrepareDeps {
  gemini: Gemini;
  readPage?: ReadPage;
  files?: FileStore;
}

type Section = { label: string; text: string };
type Draft = { sections: Section[]; mainText: string; extractedText?: string };

const join = (...parts: (string | undefined)[]) => parts.filter((p) => p?.trim()).join('\n\n');

/** What `extractedText` holds for this item (TDD §7.2). */
function extractedTextAsk(files: FileInput, video: boolean): string | undefined {
  const asks = [
    files.hasImages &&
      'All readable text in the photos, transcribed as written in its original language, line by line (an empty string if there is none).',
    files.hasScan &&
      'The text of the scanned PDF, transcribed as written in its original language (at most the first 10,000 words).',
    video &&
      'A detailed summary of the video: what is said and shown, in order, at most 1500 words, in the same language as the summary.',
  ].filter(Boolean);
  return asks.length ? asks.join(' Then: ') : undefined;
}

/** Notes: the note itself plus any text added later (M3: added text goes to ownerText). */
function note(content: ItemContent): Draft {
  return {
    sections: [
      { label: 'Note', text: content.noteText ?? '' },
      { label: 'Added later by the owner', text: content.ownerText ?? '' },
    ],
    mainText: join(content.noteText, content.ownerText),
  };
}

/** Reels, posts, TikToks: the owner's text (and any photos) is the content (FR-13). */
function social(card: ItemCard, content: ItemContent): Draft {
  const text = content.ownerText?.trim() ?? '';
  return {
    sections: [
      { label: 'Link', text: card.sourceUrl ?? card.normalizedUrl ?? '' },
      { label: 'Content', text },
    ],
    mainText: text,
  };
}

/** Photos and PDFs: the files speak; the owner's words go along (TDD §7.1). */
function files(content: ItemContent): Draft {
  const owner = content.ownerText?.trim() ?? '';
  return { sections: [{ label: 'Text the owner saved with it', text: owner }], mainText: owner };
}

/** YouTube: the video itself is the input (TDD §7.1). */
function youtube(card: ItemCard, content: ItemContent): Draft {
  return {
    sections: [
      { label: 'Link', text: card.normalizedUrl ?? card.sourceUrl ?? '' },
      { label: 'Text the owner saved with the video', text: content.ownerText?.trim() ?? '' },
    ],
    mainText: content.ownerText?.trim() ?? '',
  };
}

/** Web links: Readability article text, og: tags as fallback, plus the owner's text (TDD §7.1). */
async function link(
  card: ItemCard,
  content: ItemContent,
  readPage: ReadPage,
  hasFiles: boolean,
  fixedText: string,
): Promise<Draft | 'needs_content'> {
  const url = card.normalizedUrl ?? card.sourceUrl;
  const owner = content.ownerText?.trim() ?? '';
  if (!url) throw new ProcessError('This link has no address');
  // The owner corrected the article text (M6): it is used as is, the page isn't read again.
  if (fixedText) {
    return {
      sections: [
        { label: 'Link', text: url },
        { label: 'Text the owner saved with the link', text: owner },
      ],
      mainText: owner,
    };
  }

  const isShareGoogle = /^https?:\/\/share\.google\//i.test(url);
  let page: Awaited<ReturnType<ReadPage>> | null = null;
  let problem = 'Couldn’t read that page';
  try {
    page = await readPage(url);
    // A link that ends on a Google page in a server fetch (share.google links only
    // forward in a browser, M3 gotcha) didn't give the article.
    if (isGoogleLanding(page.finalUrl) && (isShareGoogle || !isGoogleLanding(url))) page = null;
  } catch (err) {
    if (!(err instanceof PageError)) throw err;
    problem = err.message;
  }

  const article = page?.text ?? '';
  const hasPage = !!(article || page?.description || page?.title);
  if (!hasPage && !owner && !hasFiles) {
    if (isShareGoogle) return 'needs_content';
    throw new ProcessError(problem);
  }

  return {
    sections: [
      { label: 'Link', text: url },
      { label: 'Page title', text: page?.title ?? '' },
      { label: 'Site', text: page?.siteName ?? '' },
      { label: 'Page description', text: page?.description ?? '' },
      { label: 'Article text', text: article.slice(0, config.generationInputChars) },
      { label: 'Text the owner saved with the link', text: owner },
    ],
    mainText: join(article || page?.description, owner) || page?.title || url,
    ...(article ? { extractedText: article.slice(0, config.maxTextChars) } : {}),
  };
}

/** Types that keep their own text as the main text (TDD §7.2 "except notes and reels"). */
const OWN_TEXT: ReadonlySet<ItemType> = new Set(['note', 'instagram_reel', 'tiktok']);

/**
 * Text the owner corrected on the item page (M6): it replaces what files, pages and
 * the model would give, so a re-run doesn't overwrite the correction. Notes, reels and
 * TikToks keep their own text anyway.
 */
function ownerFixedText(card: ItemCard, content: ItemContent): string {
  if (!content.extractedTextSetByOwner || OWN_TEXT.has(card.type)) return '';
  return content.extractedText?.trim() ?? '';
}

/** Prepares the model input for an item by type (TDD §7.1). */
export async function prepareInput(
  itemId: string,
  card: ItemCard,
  content: ItemContent,
  deps: PrepareDeps,
): Promise<Prepared> {
  const hasFiles = card.files.length > 0;
  const fixed = ownerFixedText(card, content);
  let draft: Draft | 'needs_content';
  switch (card.type) {
    case 'note':
      draft = note(content);
      break;
    case 'instagram_reel':
    case 'instagram_post':
    case 'tiktok':
      draft = social(card, content);
      break;
    case 'link':
      draft = await link(card, content, deps.readPage ?? defaultReadPage, hasFiles, fixed);
      break;
    case 'image':
    case 'pdf':
      if (!hasFiles) throw new ProcessError('This item has no file', { final: true });
      draft = files(content);
      break;
    case 'youtube':
      draft = youtube(card, content);
      break;
  }
  if (draft === 'needs_content') return { status: 'needs_content' };

  const video = card.type === 'youtube' ? youtubeId(card.normalizedUrl ?? card.sourceUrl) : null;
  if (card.type === 'youtube' && !video) {
    throw new ProcessError('This YouTube link has no video id', { final: true });
  }
  if (fixed) {
    draft.sections.push({
      label: 'Transcript / extracted text (corrected by the owner)',
      text: fixed.slice(0, config.generationInputChars),
    });
    draft.mainText = join(draft.mainText, fixed);
  }
  if (!draft.mainText && !hasFiles && !video) {
    if (card.type === 'note') throw new ProcessError('This note is empty', { final: true });
    return { status: 'needs_content' };
  }

  const fileInput = await prepareFiles(
    itemId,
    card,
    { gemini: deps.gemini, files: deps.files ?? bucketStore },
    { ownerText: !!fixed },
  );
  const ask = fixed ? undefined : extractedTextAsk(fileInput, !!video);
  const extractedText = fixed || join(draft.extractedText, fileInput.pdfText);
  const thumb = video
    ? { url: youtubeThumb(video) }
    : fileInput.thumb
      ? { data: fileInput.thumb }
      : undefined;

  return {
    status: 'ok',
    item: itemBlock(card.type, [...draft.sections, ...fileInput.sections]),
    media: {
      parts: [...fileInput.parts, ...(video ? [{ fileData: { fileUri: videoUrl(video) } }] : [])],
      ...(ask ? { extractedText: ask } : {}),
      ...(video ? { lowMediaResolution: true } : {}),
    },
    mainText: join(draft.mainText, fileInput.pdfText),
    ...(extractedText ? { extractedText: extractedText.slice(0, config.maxTextChars) } : {}),
    keepModelText: !fixed && !OWN_TEXT.has(card.type),
    ...(thumb ? { thumb } : {}),
    converted: fileInput.converted,
    pages: fileInput.pages,
  };
}

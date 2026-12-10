import { FieldValue, Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { config } from '@mimmo/shared/config';
import { buildSearchTerms } from '@mimmo/shared/text/terms';
import type { ItemCard, ItemContent } from '@mimmo/shared/types/item';
import { db } from '../lib/admin';
import { QuotaError, type Gemini } from '../lib/gemini';
import { deleteQuietly } from '../items/uploads';
import { isReceivingParts } from '../items/shareParts';
import { bucketStore, thumbPath, type FileStore } from './inputs/files';
import { prepareInput, type Prepared } from './inputs/prepare';
import type { ReadPage } from './inputs/readPage';
import { mediaError } from './inputs/youtube';
import { ProcessError } from './processError';
import { buildRequest } from './prompt';
import { parseGeneration, type Generation } from './schema';
import { assignTopics, loadTopics, promptTopics } from './topics';

export interface ProcessDeps {
  gemini: Gemini;
  readPage?: ReadPage;
  files?: FileStore;
  now?: () => Date;
}

export type ProcessOutcome = 'ready' | 'queued' | 'failed' | 'needs_content' | 'skipped' | 'stale';

const QUOTA_MESSAGE = 'Waiting for the AI — it will try again automatically';
const GENERIC_ERROR = 'The AI couldn’t process this item';

/** Embedding input (TDD §7.4). */
export function embeddingText(gen: Generation, terms: string[], mainText: string): string {
  const entities = gen.entities
    .map((e) => (e.details ? `${e.name} (${e.details})` : e.name))
    .join(', ');
  const text = [
    gen.summary,
    entities,
    terms.join(', '),
    mainText.slice(0, config.embeddingInputChars),
  ]
    .filter(Boolean)
    .join(' · ');
  return `title: ${gen.title} | text: ${text}`;
}

/**
 * Runs `write` only if this run is still the item's current one: still `processing`
 * with the same `proc.runId` (an edit, added content or Retry mid-run starts a new
 * run, M3 note). Returns false when stale.
 */
async function ifCurrent(
  ref: DocumentReference,
  runId: string,
  write: (tx: FirebaseFirestore.Transaction, card: ItemCard<Timestamp>) => void | Promise<void>,
): Promise<boolean> {
  return db.runTransaction(async (tx) => {
    const card = (await tx.get(ref)).data() as ItemCard<Timestamp> | undefined;
    if (!card || card.status !== 'processing' || card.proc.runId !== runId) return false;
    await write(tx, card);
    return true;
  });
}

const join = (...parts: (string | undefined)[]) => parts.filter((p) => p?.trim()).join('\n\n');

/**
 * Stores what the files gave before the AI is asked, so a `queued` item already shows
 * them: the thumbnail, HEIC photos swapped for their JPEG copies (TDD §6.2), page counts.
 */
async function saveMedia(
  ref: DocumentReference,
  runId: string,
  input: Extract<Prepared, { status: 'ok' }>,
  files: FileStore,
  before: ItemCard<Timestamp>,
): Promise<void> {
  const { thumb, converted, pages } = input;
  let thumbValue: string | undefined;
  if (thumb && 'url' in thumb) thumbValue = thumb.url;
  if (thumb && 'data' in thumb) {
    thumbValue = thumbPath(ref.id);
    // Files are only ever appended, so the first one (the thumbnail's source) stays the
    // same; rewriting would also reset the download link the web app has cached.
    if (before.thumb !== thumbValue) await files.write(thumbValue, thumb.data, 'image/jpeg');
  }
  if (!thumbValue && converted.size === 0 && pages.size === 0) return;

  const swapped: string[] = [];
  const done = await ifCurrent(ref, runId, (tx, card) => {
    swapped.length = 0; // the transaction may run more than once
    const next = card.files.map((f) => {
      const c = converted.get(f.path);
      if (c) swapped.push(f.path);
      const file = c ?? f;
      const n = pages.get(f.path);
      return n ? { ...file, pages: n } : file;
    });
    tx.update(ref, {
      ...(thumbValue && card.thumb !== thumbValue ? { thumb: thumbValue } : {}),
      files: next,
    });
  });
  // Only once the card points at the JPEG copies; a stale run leaves the HEIC in place.
  if (done) await deleteQuietly(swapped);
}

/**
 * AI processing of one item (TDD §7): prepare input → generation → embedding →
 * topics + card + content + index in one transaction. `runId` comes with the task;
 * `attempt` is 1-based.
 * Quota → `queued` (no attempt used); other errors are re-thrown so Cloud Tasks
 * retries, and the last attempt marks the item `failed` (D12).
 */
export async function processItem(
  itemId: string,
  runId: string,
  attempt: number,
  deps: ProcessDeps,
): Promise<ProcessOutcome> {
  const now = deps.now ?? (() => new Date());
  const ref = db.collection('items').doc(itemId);
  const [cardSnap, contentSnap] = await Promise.all([
    ref.get(),
    ref.collection('content').doc('main').get(),
  ]);
  const card = cardSnap.data() as ItemCard<Timestamp> | undefined;
  if (
    !card ||
    card.status !== 'processing' ||
    card.proc.runId !== runId ||
    isReceivingParts(card)
  ) {
    return 'skipped';
  }
  const content = (contentSnap.data() ?? {}) as ItemContent;

  try {
    const files = deps.files ?? bucketStore;
    const input = await prepareInput(itemId, card, content, {
      gemini: deps.gemini,
      files,
      ...(deps.readPage ? { readPage: deps.readPage } : {}),
    });
    if (input.status === 'needs_content') {
      const done = await ifCurrent(ref, runId, (tx) => {
        tx.update(ref, {
          status: 'needs_content',
          updatedAt: FieldValue.serverTimestamp(),
          'proc.lastError': null,
        });
      });
      return done ? 'needs_content' : 'stale';
    }

    await saveMedia(ref, runId, input, files, card);

    const known = await loadTopics();
    const request = buildRequest(input.item, promptTopics(known), input.media);
    const gen = parseGeneration(
      await deps.gemini.generateJson(request).catch((err: unknown) => {
        throw mediaError(err, card.type === 'youtube');
      }),
    );
    const mainText = join(input.mainText, gen.extractedText);
    const extractedText = join(
      input.extractedText,
      input.keepModelText ? gen.extractedText : undefined,
    ).slice(0, config.maxTextChars);
    const terms = buildSearchTerms(
      gen.searchTerms,
      gen.entities.map((e) => e.name),
      config.maxSearchTerms,
    );
    const embedding = await deps.gemini.embed(embeddingText(gen, terms, mainText));

    const done = await ifCurrent(ref, runId, async (tx, fresh) => {
      const topicsNow = await loadTopics(tx);
      const topicIds = assignTopics(tx, topicsNow, gen.topics, fresh.topicIds ?? []);
      tx.update(ref, {
        ...(fresh.titleSetByOwner ? {} : { title: gen.title }),
        summary: gen.summary,
        ...(gen.language ? { language: gen.language } : {}),
        entities: gen.entities,
        topicIds,
        status: 'ready',
        updatedAt: FieldValue.serverTimestamp(),
        'proc.attempts': attempt,
        'proc.lastError': null,
        'proc.nextAttemptAt': null,
        'proc.stalls': 0,
      });
      if (extractedText) {
        tx.set(ref.collection('content').doc('main'), { extractedText }, { merge: true });
      }
      tx.set(db.collection('itemIndex').doc(itemId), {
        embedding: FieldValue.vector(embedding),
        searchTerms: terms,
        topicIds,
        type: fresh.type,
        createdAt: fresh.createdAt,
      });
    });
    return done ? 'ready' : 'stale';
  } catch (err) {
    if (err instanceof QuotaError) {
      logger.warn('processItem: Gemini said wait', { itemId, error: err.message });
      const done = await ifCurrent(ref, runId, (tx) => {
        tx.update(ref, {
          status: 'queued',
          updatedAt: FieldValue.serverTimestamp(),
          'proc.lastError': QUOTA_MESSAGE,
          'proc.nextAttemptAt': Timestamp.fromMillis(now().getTime() + config.quotaRetryMs),
        });
      });
      return done ? 'queued' : 'stale';
    }

    const message = err instanceof ProcessError ? err.message : GENERIC_ERROR;
    logger.warn('processItem attempt failed', { itemId, attempt, error: String(err) });
    if (attempt >= config.maxAttempts || (err instanceof ProcessError && err.final)) {
      const done = await ifCurrent(ref, runId, (tx) => {
        tx.update(ref, {
          status: 'failed',
          updatedAt: FieldValue.serverTimestamp(),
          'proc.attempts': attempt,
          'proc.lastError': message,
        });
      });
      return done ? 'failed' : 'stale';
    }
    // The task retries this same run (same runId).
    await ref
      .update({ 'proc.attempts': attempt, 'proc.lastError': message })
      .catch(() => undefined);
    throw err;
  }
}

import { FieldValue } from 'firebase-admin/firestore';
import { config } from '@mimmo/shared/config';
import { detect } from '@mimmo/shared/detect/detect';
import type { CaptureResponse, ItemContent, ItemFile, ItemType } from '@mimmo/shared/types/item';
import { db } from '../lib/admin';
import { enqueueProcessing, newRunId } from '../processing/enqueue';
import { CaptureError } from './captureError';
import { dedupeDocId, fileKey, urlKey } from './dedupeKey';
import { duplicateReply, findDuplicate, savedReply, type Existing } from './duplicate';
import { resolveShortLink } from './resolveShortLink';
import { copyIntoItem, deleteQuietly, uploadPathsOf, type InspectedFile } from './uploads';

export interface CreateItemInput {
  text: string;
  /** The Shortcut's shared link, apart from the clipboard text (TDD §11). */
  url?: string;
  /** Checked files: web uploads or files from the Shortcut's request. */
  files: InspectedFile[];
  /** Multi-image share from the Shortcut (§6.6): skip the duplicate check until the last part. */
  share?: { totalParts: number };
}

export interface CreateItemDeps {
  resolve?: (normalized: string) => Promise<string>;
  now?: () => Date;
}

/** Reels and TikToks: the owner's text is the content (FR-13). */
export const TEXT_IS_CONTENT: ReadonlySet<ItemType> = new Set(['instagram_reel', 'tiktok']);

/**
 * The one way an item is born, for the web app and the Shortcut:
 * detect → duplicate check and item creation in one transaction (TDD §6.4, §6.5).
 * A new `processing` item is queued for the AI (M4); a multi-image share waits for its last part.
 */
export async function createItem(
  input: CreateItemInput,
  deps: CreateItemDeps = {},
): Promise<CaptureResponse> {
  const { text, url, files: inspected, share } = input;
  const now = deps.now ?? (() => new Date());
  if (text.length + (url?.length ?? 0) > config.maxTextChars) {
    throw new CaptureError('That text is too long to save');
  }

  const found = detect({ text, url, fileKinds: inspected.map((f) => f.kind) });
  if (!found.ok) throw new CaptureError(found.message);
  if (share && found.type !== 'image') throw new CaptureError('Only photos can be sent in parts');

  const normalizedUrl = found.normalizedUrl
    ? await (deps.resolve ?? resolveShortLink)(found.normalizedUrl)
    : undefined;

  const key = share
    ? null // checked when the last part arrives (§6.6)
    : found.type === 'image' || found.type === 'pdf'
      ? fileKey(inspected.map((f) => f.sha256))
      : normalizedUrl
        ? urlKey(normalizedUrl)
        : null; // notes are never de-duplicated

  // Cheap early answer, so a duplicate never stores its files; the transaction decides.
  if (key) {
    const early = await findDuplicate(key, now);
    if (early) {
      await deleteQuietly(uploadPathsOf(inspected));
      return duplicateReply(early, now());
    }
  }

  const itemRef = db.collection('items').doc();
  const files: ItemFile[] = await copyIntoItem(itemRef.id, inspected);

  const content: ItemContent = {};
  if (found.noteText !== undefined) content.noteText = found.noteText;
  if (found.ownerText) {
    content.ownerText = found.ownerText;
    if (TEXT_IS_CONTENT.has(found.type)) content.extractedText = found.ownerText;
  }

  const card = {
    type: found.type,
    status: found.needsContent ? 'needs_content' : 'processing',
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    ...(found.sourceUrl ? { sourceUrl: found.sourceUrl } : {}),
    ...(normalizedUrl ? { normalizedUrl } : {}),
    titleSetByOwner: false,
    entities: [],
    topicIds: [],
    files,
    ...(found.noteText ? { preview: found.noteText.trim().slice(0, config.previewChars) } : {}),
    proc: {
      attempts: 0,
      lastError: null,
      nextAttemptAt: null,
      reason: 'new',
      runId: newRunId(),
      ...(share ? { totalParts: share.totalParts, receivedParts: 1, receivedIdx: [0] } : {}),
    },
  };

  let existing: Existing | null = null;
  try {
    existing = await db.runTransaction(async (tx) => {
      const dedupeRef = key ? db.collection('dedupe').doc(dedupeDocId(key)) : null;
      if (dedupeRef) {
        const dup = await findDuplicate(key!, now, tx);
        if (dup) return dup;
        tx.create(dedupeRef, { itemId: itemRef.id, key, createdAt: FieldValue.serverTimestamp() });
      }
      tx.create(itemRef, card);
      tx.create(itemRef.collection('content').doc('main'), content);
      return null;
    });
  } catch (err) {
    await deleteQuietly(files.map((f) => f.path));
    throw err;
  }

  await deleteQuietly([...uploadPathsOf(inspected), ...(existing ? files.map((f) => f.path) : [])]);
  if (!existing && card.status === 'processing' && !share)
    await enqueueProcessing(itemRef.id, card.proc.runId);
  return existing ? duplicateReply(existing, now()) : savedReply(itemRef.id);
}

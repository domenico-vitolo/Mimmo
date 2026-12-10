import { FieldValue } from 'firebase-admin/firestore';
import { config } from '@mimmo/shared/config';
import { findLinks, normaliseUrl } from '@mimmo/shared/url/normalise';
import type { CaptureResponse, ItemCard, ItemContent } from '@mimmo/shared/types/item';
import { db } from '../lib/admin';
import { enqueueProcessing, newRunId } from '../processing/enqueue';
import { CaptureError } from './captureError';
import { TEXT_IS_CONTENT } from './createItem';
import { savedReply } from './duplicate';
import { isReceivingParts } from './shareParts';
import { copyIntoItem, deleteQuietly, uploadPathsOf, type InspectedFile } from './uploads';

const ITEM_GONE = 'That item no longer exists';

/** The added text without the item's own link (the owner often pastes it along). */
function addedWords(text: string, normalizedUrl: string | undefined): string {
  const trimmed = text.trim();
  if (!normalizedUrl) return trimmed;
  return findLinks(trimmed)
    .filter((l) => normaliseUrl(l) === normalizedUrl)
    .reduce((t, l) => t.replace(l, ''), trimmed)
    .trim();
}

/**
 * Adds text and/or files to an existing item (TDD §6.7, FR-15): text is appended to
 * `ownerText`, files to `files`, `proc.reason = content_added`, status → `processing`.
 * The item is then queued for the AI again.
 */
export async function addContent(
  itemId: string,
  text: string,
  inspected: InspectedFile[],
): Promise<CaptureResponse> {
  const itemRef = db.collection('items').doc(itemId);
  const contentRef = itemRef.collection('content').doc('main');
  const before = (await itemRef.get()).data() as ItemCard | undefined;
  if (!before) throw new CaptureError(ITEM_GONE);
  if (isReceivingParts(before)) throw new CaptureError('Wait until all the photos have arrived');

  const words = addedWords(text, before.normalizedUrl);
  if (!words && inspected.length === 0) throw new CaptureError('Write something or attach a file');
  if (text.length > config.maxTextChars) throw new CaptureError('That text is too long to save');
  if (before.files.length + inspected.length > config.maxFilesPerItem) {
    throw new CaptureError(`An item can hold at most ${config.maxFilesPerItem} files`);
  }

  const runId = newRunId();
  const stored = await copyIntoItem(
    itemId,
    inspected,
    before.files.map((f) => f.sha256),
  );

  try {
    await db.runTransaction(async (tx) => {
      const [cardSnap, contentSnap] = await Promise.all([tx.get(itemRef), tx.get(contentRef)]);
      const card = cardSnap.data() as ItemCard | undefined;
      if (!card) throw new CaptureError(ITEM_GONE);
      const known = new Set(card.files.map((f) => f.sha256));
      const files = [...card.files, ...stored.filter((f) => !known.has(f.sha256))];

      const content = (contentSnap.data() ?? {}) as ItemContent;
      const update: ItemContent = {};
      if (words) {
        const ownerText = content.ownerText
          ? `${content.ownerText}${config.addedTextSeparator}${words}`
          : words;
        if (ownerText.length > config.maxTextChars) {
          throw new CaptureError('That text is too long to save');
        }
        update.ownerText = ownerText;
        if (TEXT_IS_CONTENT.has(card.type)) update.extractedText = ownerText;
      }

      tx.set(contentRef, update, { merge: true });
      tx.update(itemRef, {
        files,
        status: 'processing',
        updatedAt: FieldValue.serverTimestamp(),
        'proc.attempts': 0,
        'proc.lastError': null,
        'proc.nextAttemptAt': null,
        'proc.reason': 'content_added',
        'proc.runId': runId,
        'proc.stalls': 0,
      });
    });
  } catch (err) {
    const kept = new Set(before.files.map((f) => f.path));
    await deleteQuietly(stored.map((f) => f.path).filter((p) => !kept.has(p)));
    throw err;
  }

  await deleteQuietly(uploadPathsOf(inspected));
  await enqueueProcessing(itemId, runId);
  return savedReply(itemId);
}

import { FieldValue } from 'firebase-admin/firestore';
import type { CaptureResponse, ItemCard, ItemFile } from '@mimmo/shared/types/item';
import { bucket, db } from '../lib/admin';
import { enqueueProcessing, newRunId } from '../processing/enqueue';
import { CaptureError } from './captureError';
import { dedupeDocId, fileKey } from './dedupeKey';
import { duplicateReply, findDuplicate, savedReply, type Existing } from './duplicate';
import { copyIntoItem, deleteQuietly, type InspectedFile } from './uploads';

const SHARE_GONE = 'That share was interrupted — share the photos again';

/** True while a multi-image share is still waiting for parts (§6.6). */
export function isReceivingParts(card: Pick<ItemCard, 'proc'>): boolean {
  const { totalParts, receivedParts } = card.proc;
  return totalParts !== undefined && (receivedParts ?? 0) < totalParts;
}

function checkReceiving(card: ItemCard | undefined, totalParts: number): ItemCard {
  if (!card || card.type !== 'image' || card.proc.totalParts !== totalParts) {
    throw new CaptureError(SHARE_GONE);
  }
  if (!isReceivingParts(card)) throw new CaptureError(SHARE_GONE);
  return card;
}

/**
 * Parts 2…N of a multi-image share from the Shortcut (TDD §6.6): the photo joins
 * the item from part 1. When the last part arrives the duplicate check runs on the
 * whole set; on a match the new item is deleted and the reply is `duplicate`.
 * A completed share is queued for the AI (M4).
 */
export async function addPart(
  itemId: string,
  partIndex: number,
  totalParts: number,
  inspected: InspectedFile[],
  now: () => Date,
): Promise<CaptureResponse> {
  const itemRef = db.collection('items').doc(itemId);
  const before = checkReceiving((await itemRef.get()).data() as ItemCard | undefined, totalParts);
  // iOS resent a part that already arrived: nothing to add.
  if (before.proc.receivedIdx?.includes(partIndex)) return savedReply(itemId);
  const stored: ItemFile[] = await copyIntoItem(
    itemId,
    inspected,
    before.files.map((f) => f.sha256),
  );

  let duplicate: Existing | null = null;
  let repeated = false;
  let completed = false;
  const runId = newRunId();
  try {
    duplicate = await db.runTransaction(async (tx) => {
      repeated = false;
      completed = false;
      const card = checkReceiving(
        (await tx.get(itemRef)).data() as ItemCard | undefined,
        totalParts,
      );
      const seen = card.proc.receivedIdx ?? [];
      if (seen.includes(partIndex)) {
        repeated = true;
        return null;
      }
      const known = new Set(card.files.map((f) => f.sha256));
      const files = [...card.files, ...stored.filter((f) => !known.has(f.sha256))];
      const receivedIdx = [...seen, partIndex];
      const receivedParts = receivedIdx.length;

      if (receivedParts === totalParts) {
        const key = fileKey(files.map((f) => f.sha256));
        const dup = await findDuplicate(key, now, tx);
        if (dup) {
          tx.delete(itemRef.collection('content').doc('main'));
          tx.delete(itemRef);
          return dup;
        }
        tx.create(db.collection('dedupe').doc(dedupeDocId(key)), {
          itemId,
          key,
          createdAt: FieldValue.serverTimestamp(),
        });
        completed = true;
      }
      tx.update(itemRef, {
        files,
        'proc.receivedParts': receivedParts,
        'proc.receivedIdx': receivedIdx,
        ...(receivedParts === totalParts ? { 'proc.runId': runId } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return null;
    });
  } catch (err) {
    // Files already in the item stay; only this part's new ones go.
    const kept = new Set(before.files.map((f) => f.path));
    await deleteQuietly(stored.map((f) => f.path).filter((p) => !kept.has(p)));
    throw err;
  }

  if (repeated) {
    const kept = new Set(before.files.map((f) => f.path));
    await deleteQuietly(stored.map((f) => f.path).filter((p) => !kept.has(p)));
    return savedReply(itemId);
  }
  if (duplicate) {
    await bucket()
      .deleteFiles({ prefix: `items/${itemId}/` })
      .catch(() => undefined);
    return duplicateReply(duplicate, now());
  }
  if (completed) await enqueueProcessing(itemId, runId);
  return savedReply(itemId);
}

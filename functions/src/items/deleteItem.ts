import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import type { DeleteItemRequest, DeleteItemResponse, ItemCard } from '@mimmo/shared/types/item';
import { bucket, db } from '../lib/admin';
import { requireOwner } from '../lib/owner';

/** `proc.runId` of an item being deleted: no run matches it. */
export const DELETING = 'deleted';

/**
 * Permanent delete (TDD §7.6, D14), in this order: Storage files → `content/main` →
 * `itemIndex` → `dedupe` docs → topic counts → the card. The card goes last, so a
 * delete that stops half-way can simply be repeated. A run still processing the item
 * finds no card and discards its result (`ifCurrent`).
 */
export async function deleteItem(itemId: string): Promise<DeleteItemResponse> {
  const itemRef = db.collection('items').doc(itemId);
  const contentRef = itemRef.collection('content').doc('main');
  const indexRef = db.collection('itemIndex').doc(itemId);
  // First, end any run in flight: its writes check `proc.runId` (`ifCurrent`), so one
  // finishing mid-delete can't bring back the index, content or thumbnail.
  const found = await db.runTransaction(async (tx) => {
    if (!(await tx.get(itemRef)).exists) return false;
    tx.update(itemRef, { 'proc.runId': DELETING });
    return true;
  });
  if (!found) return { status: 'ok' }; // already gone

  // Every file under the item's folder: kept files, thumb.jpg, stale JPEG copies (M5 note).
  await bucket().deleteFiles({ prefix: `items/${itemId}/` });
  await contentRef.delete();
  await indexRef.delete();
  // By itemId: added files change the file hash, so older `file:` keys stay behind (M3 note).
  const dedupe = await db.collection('dedupe').where('itemId', '==', itemId).get();
  await Promise.all(dedupe.docs.map((d) => d.ref.delete()));

  await db.runTransaction(async (tx) => {
    const card = (await tx.get(itemRef)).data() as ItemCard | undefined;
    if (!card) return;
    const topicRefs = (card.topicIds ?? []).map((id) => db.collection('topics').doc(id));
    const topics = topicRefs.length ? await tx.getAll(...topicRefs) : [];
    for (const t of topics) {
      if (!t.exists) continue;
      tx.update(t.ref, {
        itemCount: FieldValue.increment(-1),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    // Again with the card, in case anything was written back in between.
    tx.delete(contentRef);
    tx.delete(indexRef);
    tx.delete(itemRef);
  });
  // A run that read the item before the first step may still have written a thumbnail.
  await bucket().deleteFiles({ prefix: `items/${itemId}/` });
  return { status: 'ok' };
}

/** `deleteItem` callable: owner check → validate → service. */
export async function handleDeleteItem(
  request: Pick<CallableRequest, 'auth' | 'data'>,
): Promise<DeleteItemResponse> {
  requireOwner(request);
  const itemId = (request.data as DeleteItemRequest | undefined)?.itemId;
  if (typeof itemId !== 'string' || !/^[A-Za-z0-9]{1,64}$/.test(itemId)) {
    throw new HttpsError('invalid-argument', 'Something went wrong — try again');
  }
  return deleteItem(itemId);
}

export const deleteItemFn = onCall({ timeoutSeconds: 120 }, (request) => handleDeleteItem(request));

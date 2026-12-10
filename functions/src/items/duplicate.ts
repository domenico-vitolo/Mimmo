import type { Timestamp, Transaction } from 'firebase-admin/firestore';
import { config } from '@mimmo/shared/config';
import { alreadySavedMessage } from '@mimmo/shared/text/savedDate';
import type { CaptureResponse } from '@mimmo/shared/types/item';
import { db } from '../lib/admin';
import { dedupeDocId } from './dedupeKey';

/** The item a duplicate points to (TDD §6.5). */
export interface Existing {
  itemId: string;
  createdAt: Date;
}

/** Reads `dedupe/{key}`; inside a transaction when one is given. */
export async function findDuplicate(
  key: string,
  now: () => Date,
  tx?: Transaction,
): Promise<Existing | null> {
  const ref = db.collection('dedupe').doc(dedupeDocId(key));
  const snap = tx ? await tx.get(ref) : await ref.get();
  if (!snap.exists) return null;
  const data = snap.data() as { itemId: string; createdAt?: Timestamp };
  return { itemId: data.itemId, createdAt: data.createdAt?.toDate() ?? now() };
}

/** "Already saved on 3 Dec" (TDD §6.1). */
export function duplicateReply(existing: Existing, now: Date): CaptureResponse {
  return {
    status: 'duplicate',
    itemId: existing.itemId,
    message: alreadySavedMessage(existing.createdAt, now, config.timeZone),
    savedAt: existing.createdAt.toISOString(),
  };
}

export const savedReply = (itemId: string): CaptureResponse => ({
  status: 'saved',
  itemId,
  message: 'Saved to Mimmo',
});

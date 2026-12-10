import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import type { ItemCard, RetryItemRequest, RetryItemResponse } from '@mimmo/shared/types/item';
import { db } from '../lib/admin';
import { requireOwner } from '../lib/owner';
import { enqueueProcessing, newRunId } from './enqueue';

/** Service: a `failed` (or `queued`) item goes back to `processing` (TDD §7.5, Retry button). */
export async function retryItem(itemId: string): Promise<RetryItemResponse> {
  const ref = db.collection('items').doc(itemId);
  const runId = newRunId();
  const result = await db.runTransaction(async (tx) => {
    const card = (await tx.get(ref)).data() as ItemCard | undefined;
    if (!card) return 'That item no longer exists';
    if (card.status !== 'failed' && card.status !== 'queued') return null;
    tx.update(ref, {
      status: 'processing',
      updatedAt: FieldValue.serverTimestamp(),
      'proc.attempts': 0,
      'proc.lastError': null,
      'proc.nextAttemptAt': null,
      'proc.reason': 'retry',
      'proc.runId': runId,
      'proc.stalls': 0,
    });
    return 'restarted';
  });
  if (result === 'restarted') {
    await enqueueProcessing(itemId, runId);
    return { status: 'ok' };
  }
  return result ? { status: 'error', message: result } : { status: 'ok' };
}

/** `retryItem` callable: owner check → validate → service. */
export async function handleRetryItem(
  request: Pick<CallableRequest, 'auth' | 'data'>,
): Promise<RetryItemResponse> {
  requireOwner(request);
  const itemId = (request.data as RetryItemRequest | undefined)?.itemId;
  if (typeof itemId !== 'string' || !/^[A-Za-z0-9]{1,64}$/.test(itemId)) {
    throw new HttpsError('invalid-argument', 'Something went wrong — try again');
  }
  return retryItem(itemId);
}

export const retryItemFn = onCall((request) => handleRetryItem(request));

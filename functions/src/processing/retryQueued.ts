import { FieldValue, Timestamp, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';
import { config } from '@mimmo/shared/config';
import type { ItemCard } from '@mimmo/shared/types/item';
import { bucket, db } from '../lib/admin';
import { dedupeDocId, fileKey } from '../items/dedupeKey';
import { findDuplicate } from '../items/duplicate';
import { isReceivingParts } from '../items/shareParts';
import { enqueueProcessing, newRunId } from './enqueue';

export interface RetryReport {
  queued: number;
  shares: number;
  stalled: number;
  failed: number;
}

type Card = ItemCard<Timestamp>;
const items = () => db.collection('items');
const STALLED_MESSAGE = 'The AI couldn’t process this item';

/**
 * Starts a new run for an item if `check` still holds: `processing`, a fresh
 * `proc.runId`, enqueued. `extra` adds fields to the same write.
 */
async function restart(
  id: string,
  check: (card: Card) => boolean,
  extra: (card: Card) => Record<string, unknown> = () => ({}),
): Promise<boolean> {
  const ref = items().doc(id);
  const runId = newRunId();
  const ok = await db.runTransaction(async (tx) => {
    const card = (await tx.get(ref)).data() as Card | undefined;
    if (!card || !check(card)) return false;
    tx.update(ref, {
      status: 'processing',
      updatedAt: FieldValue.serverTimestamp(),
      'proc.runId': runId,
      ...extra(card),
    });
    return true;
  });
  if (ok) await enqueueProcessing(id, runId);
  return ok;
}

/** A run that lost its task too often (crash, timeout): `failed` with Retry (D12). */
async function markFailed(id: string, cutoff: number): Promise<boolean> {
  const ref = items().doc(id);
  return db.runTransaction(async (tx) => {
    const card = (await tx.get(ref)).data() as Card | undefined;
    if (!card || card.status !== 'processing' || card.updatedAt.toMillis() > cutoff) return false;
    tx.update(ref, {
      status: 'failed',
      updatedAt: FieldValue.serverTimestamp(),
      'proc.lastError': card.proc.lastError ?? STALLED_MESSAGE,
    });
    return true;
  });
}

/**
 * A multi-image share that stopped receiving parts is finished with what arrived
 * (M3 note): `totalParts = receivedParts`, dedupe doc written. If those photos were
 * already saved, the new item is removed as `addPart` would (§6.6).
 */
async function finishShare(id: string, cutoff: number): Promise<'done' | 'duplicate' | null> {
  const ref = items().doc(id);
  const runId = newRunId();
  const result = await db.runTransaction(async (tx) => {
    const card = (await tx.get(ref)).data() as Card | undefined;
    if (!card || card.status !== 'processing' || !isReceivingParts(card)) return null;
    if (card.updatedAt.toMillis() > cutoff) return null;
    const key = fileKey(card.files.map((f) => f.sha256));
    const dup = await findDuplicate(key, () => new Date(), tx);
    if (dup && dup.itemId !== id) {
      tx.delete(ref.collection('content').doc('main'));
      tx.delete(ref);
      return 'duplicate' as const;
    }
    if (!dup) {
      tx.create(db.collection('dedupe').doc(dedupeDocId(key)), {
        itemId: id,
        key,
        createdAt: card.updatedAt,
      });
    }
    tx.update(ref, {
      'proc.totalParts': card.proc.receivedParts ?? card.files.length,
      'proc.runId': runId,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return 'done' as const;
  });
  if (result === 'done') await enqueueProcessing(id, runId);
  if (result === 'duplicate') {
    await bucket()
      .deleteFiles({ prefix: `items/${id}/` })
      .catch(() => undefined);
  }
  return result;
}

/** `processing` items untouched since `cutoff`, oldest first, paged up to a cap. */
async function* waitingItems(cutoff: Timestamp): AsyncGenerator<QueryDocumentSnapshot> {
  let last: QueryDocumentSnapshot | undefined;
  let seen = 0;
  while (seen < config.stalledScanMax) {
    let q = items()
      .where('status', '==', 'processing')
      .where('updatedAt', '<=', cutoff)
      .orderBy('updatedAt')
      .limit(100);
    if (last) q = q.startAfter(last);
    const page = await q.get();
    for (const doc of page.docs) yield doc;
    seen += page.size;
    if (page.size < 100) return;
    last = page.docs[page.size - 1];
  }
}

/**
 * `retryQueued` (TDD §7.5), every 30 min: re-enqueues `queued` items whose wait is
 * over (≤ 10 per run), finishes stalled multi-image shares, and restarts
 * `processing` items that lost their task — which also back-fills items saved
 * before processing existed (M2–M3). A run that keeps stalling becomes `failed`.
 */
export async function retryDue(now: Date = new Date()): Promise<RetryReport> {
  const report: RetryReport = { queued: 0, shares: 0, stalled: 0, failed: 0 };

  const due = await items()
    .where('status', '==', 'queued')
    .where('proc.nextAttemptAt', '<=', Timestamp.fromDate(now))
    .orderBy('proc.nextAttemptAt')
    .limit(config.retryBatch)
    .get();
  for (const doc of due.docs) {
    if (
      await restart(
        doc.id,
        (c) => c.status === 'queued',
        () => ({ 'proc.nextAttemptAt': null }),
      )
    ) {
      report.queued++;
    }
  }

  const shareCutoff = now.getTime() - config.stalledShareMs;
  const stalledCutoff = now.getTime() - config.stalledProcessingMs;
  for await (const doc of waitingItems(Timestamp.fromMillis(shareCutoff))) {
    const card = doc.data() as Card;
    if (isReceivingParts(card)) {
      if (await finishShare(doc.id, shareCutoff)) report.shares++;
      continue;
    }
    if (card.updatedAt.toMillis() > stalledCutoff) continue;
    if ((card.proc.stalls ?? 0) >= config.maxStalls) {
      if (await markFailed(doc.id, stalledCutoff)) report.failed++;
      continue;
    }
    const restarted = await restart(
      doc.id,
      (c) => c.status === 'processing' && c.updatedAt.toMillis() <= stalledCutoff,
      (c) => ({ 'proc.stalls': (c.proc.stalls ?? 0) + 1 }),
    );
    if (restarted) report.stalled++;
  }
  return report;
}

export const retryQueued = onSchedule(
  { schedule: 'every 30 minutes', timeZone: config.timeZone, timeoutSeconds: 300 },
  async () => {
    const report = await retryDue();
    logger.info('retryQueued', report);
  },
);

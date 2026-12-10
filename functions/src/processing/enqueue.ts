import { randomUUID } from 'node:crypto';
import { getFunctions } from 'firebase-admin/functions';
import { logger } from 'firebase-functions';
import { config } from '@mimmo/shared/config';
import { app } from '../lib/admin';

type Enqueue = (itemId: string, runId: string) => Promise<void>;

/** A fresh `proc.runId`, set in the same write that (re)starts processing. */
export const newRunId = (): string => randomUUID();

let override: Enqueue | null = null;

/** Tests route enqueues to a fake (no Cloud Tasks in the emulator tests). */
export function setEnqueueForTests(fn: Enqueue | null): void {
  override = fn;
}

/**
 * Puts an item on the `processItem` queue (TDD §7). Never throws: an item whose
 * enqueue failed stays `processing` and `retryQueued` picks it up later.
 */
export async function enqueueProcessing(itemId: string, runId: string): Promise<void> {
  try {
    if (override) return await override(itemId, runId);
    await getFunctions(app)
      .taskQueue(`locations/${config.region}/functions/processItem`)
      .enqueue({ itemId, runId }, { dispatchDeadlineSeconds: 600 });
  } catch (err) {
    logger.error('enqueue failed; retryQueued will pick the item up', {
      itemId,
      error: String(err),
    });
  }
}

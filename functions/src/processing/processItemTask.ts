import { onTaskDispatched } from 'firebase-functions/v2/tasks';
import { logger } from 'firebase-functions';
import { config } from '@mimmo/shared/config';
import { GEMINI_API_KEY, gemini } from '../lib/geminiClient';
import { processItem as run } from './processItem';

/**
 * Cloud Tasks queue `processItem` (TDD §7): max 2 at a time, ≤ 0.2 dispatches/s,
 * 540 s, 1 GiB, 3 attempts. Only Cloud Tasks may invoke it.
 */
export const processItem = onTaskDispatched(
  {
    retryConfig: {
      maxAttempts: config.maxAttempts,
      minBackoffSeconds: 60,
      maxBackoffSeconds: 1800,
    },
    rateLimits: { maxConcurrentDispatches: 2, maxDispatchesPerSecond: 0.2 },
    timeoutSeconds: 540,
    memory: '1GiB',
    secrets: [GEMINI_API_KEY],
  },
  async (req) => {
    const { itemId, runId } = (req.data ?? {}) as { itemId?: unknown; runId?: unknown };
    if (
      typeof itemId !== 'string' ||
      !/^[A-Za-z0-9]{1,64}$/.test(itemId) ||
      typeof runId !== 'string'
    ) {
      logger.warn('processItem: bad task payload');
      return;
    }
    const outcome = await run(itemId, runId, req.retryCount + 1, { gemini: gemini() });
    logger.info('processItem', { itemId, outcome, attempt: req.retryCount + 1 });
  },
);

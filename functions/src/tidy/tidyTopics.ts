import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';
import { config } from '@mimmo/shared/config';
import { GEMINI_API_KEY, gemini } from '../lib/geminiClient';
import { runTidy } from './runTidy';

/**
 * `tidyTopics` (TDD §3.2, §8): Sundays 03:00 Europe/Rome. When Gemini is busy or over
 * quota the run changed nothing, so it throws and Cloud Scheduler tries again later
 * (2 retries, 10 min apart at least) instead of waiting a whole week.
 */
export const tidyTopics = onSchedule(
  {
    schedule: config.tidySchedule,
    timeZone: config.timeZone,
    timeoutSeconds: 170, // under Cloud Scheduler's 180 s attempt deadline: no overlapping retry
    secrets: [GEMINI_API_KEY],
    retryCount: 2,
    minBackoffSeconds: 600,
  },
  async () => {
    const report = await runTidy({ gemini: gemini() });
    logger.info('tidyTopics', report);
    if (report.retry) throw new Error(`tidyTopics: Gemini said wait (${report.error})`);
  },
);

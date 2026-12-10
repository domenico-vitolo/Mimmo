import { onCall } from 'firebase-functions/v2/https';
import { requireOwner } from '../lib/owner';

/**
 * Owner-only health check. Proves in M1 that functions deploy, run in the
 * right region and reject every account except the owner.
 */
export const ping = onCall((request) => {
  requireOwner(request);
  return { ok: true as const };
});

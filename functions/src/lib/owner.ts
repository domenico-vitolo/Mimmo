import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { defineString } from 'firebase-functions/params';

/** The only Google account allowed to use Mimmo (TDD §12). Set in functions/.env. */
export const OWNER_UID = defineString('OWNER_UID', {
  description: 'Firebase Auth uid of the owner (the only allowed account)',
});

/** True only when `uid` is a non-empty string equal to the configured owner uid. */
export function isOwner(uid: string | undefined | null, ownerUid: string): boolean {
  return typeof uid === 'string' && uid.length > 0 && ownerUid.length > 0 && uid === ownerUid;
}

/**
 * Guard for every callable function. Throws `unauthenticated` when signed out
 * and `permission-denied` for any account that isn't the owner.
 * Returns the owner uid so handlers can use it.
 */
export function requireOwner(request: Pick<CallableRequest, 'auth'>, ownerUid = OWNER_UID.value()): string {
  const uid = request.auth?.uid;
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Sign in to use Mimmo.');
  }
  if (!isOwner(uid, ownerUid)) {
    throw new HttpsError('permission-denied', 'This Mimmo is private.');
  }
  return uid;
}

/** The owner's uid, injected at build time. Empty means "nobody is the owner yet". */
export const OWNER_UID: string = __OWNER_UID__;

export function isOwnerUid(uid: string | undefined | null, ownerUid: string = OWNER_UID): boolean {
  return typeof uid === 'string' && uid.length > 0 && ownerUid.length > 0 && uid === ownerUid;
}

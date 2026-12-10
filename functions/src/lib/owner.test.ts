import { describe, expect, it } from 'vitest';
import { HttpsError } from 'firebase-functions/v2/https';
import { isOwner, requireOwner } from './owner';

const OWNER = 'owner-uid-123';

function authOf(uid: string) {
  return { uid, token: {} as never, rawToken: 'x' };
}

describe('isOwner', () => {
  it('accepts only the exact owner uid', () => {
    expect(isOwner(OWNER, OWNER)).toBe(true);
    expect(isOwner('someone-else', OWNER)).toBe(false);
    expect(isOwner(`${OWNER} `, OWNER)).toBe(false);
  });

  it('rejects missing uids and a missing owner setting', () => {
    expect(isOwner(undefined, OWNER)).toBe(false);
    expect(isOwner(null, OWNER)).toBe(false);
    expect(isOwner('', OWNER)).toBe(false);
    expect(isOwner('', '')).toBe(false);
    expect(isOwner(OWNER, '')).toBe(false);
  });
});

describe('requireOwner', () => {
  it('returns the uid for the owner', () => {
    expect(requireOwner({ auth: authOf(OWNER) }, OWNER)).toBe(OWNER);
  });

  it('rejects signed-out callers as unauthenticated', () => {
    try {
      requireOwner({ auth: undefined }, OWNER);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(HttpsError);
      expect((e as HttpsError).code).toBe('unauthenticated');
    }
  });

  it('rejects other accounts as permission-denied', () => {
    try {
      requireOwner({ auth: authOf('intruder') }, OWNER);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(HttpsError);
      expect((e as HttpsError).code).toBe('permission-denied');
    }
  });
});

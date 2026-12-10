import { createHash, timingSafeEqual } from 'node:crypto';

const digest = (s: string) => createHash('sha256').update(s, 'utf8').digest();

/**
 * Compares the `X-Mimmo-Key` header with the secret in constant time (TDD §6.1, §12).
 * Hashing first gives both sides the same length, so the length leaks nothing either.
 */
export function keyMatches(given: string | undefined, secret: string): boolean {
  // A secret saved with a trailing newline must still match what's typed on the phone.
  const want = secret?.trim() ?? '';
  const got = typeof given === 'string' ? given.trim() : '';
  if (!want || !got) return false;
  return timingSafeEqual(digest(got), digest(want));
}

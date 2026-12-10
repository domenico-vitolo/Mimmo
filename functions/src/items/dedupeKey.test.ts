import { describe, expect, it } from 'vitest';
import { dedupeDocId, fileKey, sha256, urlKey } from './dedupeKey';

describe('dedupe keys (TDD §6.5)', () => {
  it('link key uses the normalised URL', () => {
    expect(urlKey('https://instagram.com/reel/abc')).toBe('url:https://instagram.com/reel/abc');
  });

  it('file key ignores the order of the files', () => {
    const a = sha256('photo one');
    const b = sha256('photo two');
    expect(fileKey([a, b])).toBe(fileKey([b, a]));
    expect(fileKey([a])).not.toBe(fileKey([a, b]));
    expect(fileKey([a])).toMatch(/^file:[0-9a-f]{64}$/);
  });

  it('doc id is a hash of the key, so any URL fits in a document id', () => {
    expect(dedupeDocId(urlKey('https://example.com/a/b?c=d'))).toMatch(/^[0-9a-f]{64}$/);
  });
});

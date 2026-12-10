import { describe, expect, it } from 'vitest';
import { keyMatches } from './ingestKey';

describe('keyMatches', () => {
  it('accepts only the exact key', () => {
    expect(keyMatches('s3cret-key', 's3cret-key')).toBe(true);
    expect(keyMatches('s3cret-kez', 's3cret-key')).toBe(false);
    expect(keyMatches('s3cret', 's3cret-key')).toBe(false);
  });

  it('ignores stray spaces and newlines around either side', () => {
    expect(keyMatches('s3cret-key', 's3cret-key\n')).toBe(true);
    expect(keyMatches(' s3cret-key ', 's3cret-key')).toBe(true);
    expect(keyMatches('   ', 's3cret-key')).toBe(false);
  });

  it('refuses a missing key, and everything when no secret is configured', () => {
    expect(keyMatches(undefined, 's3cret-key')).toBe(false);
    expect(keyMatches('', 's3cret-key')).toBe(false);
    expect(keyMatches('', '')).toBe(false);
  });
});

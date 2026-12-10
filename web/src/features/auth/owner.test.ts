import { describe, expect, it } from 'vitest';
import { isOwnerUid } from './owner';

describe('isOwnerUid', () => {
  it('accepts only the configured owner', () => {
    expect(isOwnerUid('abc123', 'abc123')).toBe(true);
    expect(isOwnerUid('other', 'abc123')).toBe(false);
  });

  it('denies everyone when no owner is configured', () => {
    expect(isOwnerUid('abc123', '')).toBe(false);
    expect(isOwnerUid('', '')).toBe(false);
    expect(isOwnerUid(null, 'abc123')).toBe(false);
  });
});

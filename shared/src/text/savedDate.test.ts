import { describe, expect, it } from 'vitest';
import { alreadySavedMessage, dayLabel } from './savedDate';

const TZ = 'Europe/Rome';
const now = new Date('2026-12-08T10:00:00Z');

describe('dayLabel', () => {
  it('says Today, Yesterday, a short date, or a date with the year', () => {
    expect(dayLabel(new Date('2026-12-08T00:30:00+01:00'), now, TZ)).toBe('Today');
    expect(dayLabel(new Date('2026-12-07T23:30:00+01:00'), now, TZ)).toBe('Yesterday');
    expect(dayLabel(new Date('2026-12-03T12:00:00Z'), now, TZ)).toBe('3 Dec');
    expect(dayLabel(new Date('2025-06-14T12:00:00Z'), now, TZ)).toBe('14 Jun 2025');
  });

  it('uses the given time zone for the day boundary', () => {
    // 23:30 UTC on the 7th is already the 8th in Rome.
    expect(dayLabel(new Date('2026-12-07T23:30:00Z'), now, TZ)).toBe('Today');
  });
});

describe('alreadySavedMessage', () => {
  it('matches the duplicate copy', () => {
    expect(alreadySavedMessage(new Date('2026-12-03T12:00:00Z'), now, TZ)).toBe(
      'Already saved on 3 Dec',
    );
    expect(alreadySavedMessage(new Date('2026-12-08T08:00:00Z'), now, TZ)).toBe(
      'Already saved on 8 Dec',
    );
  });
});

/** "3 Dec", or "3 Dec 2025" outside the current year. */
export function shortDate(date: Date, now: Date = new Date(), timeZone?: string): string {
  const year = (d: Date) =>
    new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric' }).format(d);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: 'numeric',
    month: 'short',
    ...(year(date) === year(now) ? {} : { year: 'numeric' }),
  }).format(date);
}

/** "Today", "Yesterday", or a short date (MASTER §3.1 meta lines). */
export function dayLabel(date: Date, now: Date = new Date(), timeZone?: string): string {
  const key = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(d); // YYYY-MM-DD
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  if (key(date) === key(now)) return 'Today';
  if (key(date) === key(yesterday)) return 'Yesterday';
  return shortDate(date, now, timeZone);
}

/** Duplicate reply copy (MASTER §3.2, TDD §6.1): "Already saved on 3 Dec". */
export function alreadySavedMessage(
  savedAt: Date,
  now: Date = new Date(),
  timeZone?: string,
): string {
  return `Already saved on ${shortDate(savedAt, now, timeZone)}`;
}

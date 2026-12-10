/**
 * Term normalisation shared by processing (search terms, topic keys) and recall
 * (query terms), so both sides compare the same strings (TDD §5.3, §7.3).
 */

/** Lowercase, no accents, single spaces, no surrounding punctuation: "Café  Demel!" → "cafe demel". */
export function normaliseTerm(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}'\- ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^['-]+|['-]+$/g, '')
    .trim();
}

/** Very basic English singular form, enough to make "Pastries" and "Pastry" match. */
export function singular(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (/(sses|ches|shes|xes)$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !/(ss|us|is)$/.test(word)) {
    return word.slice(0, -1);
  }
  return word;
}

/** Topic matching key (TDD §7.3): "Pastry Shops" and "pastry shop" give the same key. */
export function topicKey(name: string): string {
  return normaliseTerm(name.replace(/[-']/g, ' '))
    .split(' ')
    .filter(Boolean)
    .map(singular)
    .join(' ');
}

/**
 * The item's `searchTerms` (TDD §5.3): normalised, de-duplicated, entity names
 * added, at most `max`. AI terms come first; entity names fill what's left.
 */
export function buildSearchTerms(aiTerms: string[], entityNames: string[], max: number): string[] {
  const out = new Set<string>();
  for (const t of [...aiTerms, ...entityNames]) {
    const n = normaliseTerm(t);
    if (n && n.length <= 60) out.add(n);
    if (out.size >= max) break;
  }
  return [...out];
}

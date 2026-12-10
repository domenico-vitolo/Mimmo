/**
 * Reciprocal rank fusion (TDD §9.1 step 6): each list adds 1 / (k + rank) to an
 * item's score (rank from 1). Ties keep the order in which items were first seen.
 */
export function fuseRanks(lists: string[][], k: number, top: number): string[] {
  const score = new Map<string, number>();
  for (const list of lists) {
    const seen = new Set<string>();
    list.forEach((id, i) => {
      if (seen.has(id)) return; // a list counts an item once
      seen.add(id);
      score.set(id, (score.get(id) ?? 0) + 1 / (k + i + 1));
    });
  }
  return [...score.entries()]
    .map(([id, s], order) => ({ id, s, order }))
    .sort((a, b) => b.s - a.s || a.order - b.order)
    .slice(0, top)
    .map((e) => e.id);
}

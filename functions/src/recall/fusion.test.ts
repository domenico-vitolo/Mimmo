import { describe, expect, it } from 'vitest';
import { fuseRanks } from './fusion';

describe('fuseRanks', () => {
  it('ranks an item found by several routes above one found by a single route', () => {
    const meaning = ['a', 'b', 'c'];
    const words = ['c', 'd'];
    const topic = ['c', 'a'];
    expect(fuseRanks([meaning, words, topic], 60, 10)).toEqual(['c', 'a', 'b', 'd']);
  });

  it('uses 1 / (k + rank)', () => {
    // b: 1/62 + 1/61 beats a: 1/61 + 1/63 by a hair
    expect(
      fuseRanks(
        [
          ['a', 'b'],
          ['b', 'x', 'a'],
        ],
        60,
        2,
      ),
    ).toEqual(['b', 'a']);
  });

  it('keeps first-seen order on ties and cuts to `top`', () => {
    expect(fuseRanks([['a'], ['b'], ['c']], 60, 2)).toEqual(['a', 'b']);
  });

  it('counts a repeated id once per list and handles empty lists', () => {
    expect(fuseRanks([['a', 'a', 'b'], []], 60, 5)).toEqual(['a', 'b']);
    expect(fuseRanks([], 60, 5)).toEqual([]);
  });
});

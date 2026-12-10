import { describe, expect, it } from 'vitest';
import { checkResult, countTopics, planTidy, TidyError, type Tree, type TidyOp } from './plan';

let n = 0;
const ids = { preferred: (p: string, name: string) => `${p}/${name}`, random: () => `r${++n}` };

/** Pastries (2 items) and Pastry shops (1) near-duplicates; Travel › Vienna; Books with 4 items. */
const tree = (): Tree => ({
  topics: [
    { id: 'pastries', name: 'Pastries', parentId: null },
    { id: 'shops', name: 'Pastry shops', parentId: null },
    { id: 'travel', name: 'Travel', parentId: null },
    { id: 'vienna', name: 'Vienna', parentId: 'travel' },
    { id: 'books', name: 'Books', parentId: null },
  ],
  items: [
    { id: 'a', topicIds: ['pastries'] },
    { id: 'b', topicIds: ['pastries', 'vienna'] },
    { id: 'c', topicIds: ['shops', 'pastries'] },
    { id: 'd', topicIds: ['books'] },
    { id: 'e', topicIds: ['books'] },
    { id: 'f', topicIds: ['books'] },
    { id: 'g', topicIds: ['books'] },
  ],
});

const merge = (from: string, into: string): TidyOp => ({ op: 'merge', from, into, reason: 'r' });
const rename = (topic: string, newName: string): TidyOp => ({
  op: 'rename',
  topic,
  newName,
  reason: 'r',
});
const split = (topic: string, subtopics: { name: string; itemIds: string[] }[]): TidyOp => ({
  op: 'split',
  topic,
  subtopics,
  reason: 'r',
});

describe('planTidy: merge', () => {
  it('moves items into the kept topic without duplicates and removes the other', () => {
    const r = planTidy(tree(), [merge('pastries', 'shops')], ids);
    expect(r.topics.has('pastries')).toBe(false);
    expect(r.removed).toEqual(['pastries']);
    expect(r.itemTopics.get('a')).toEqual(['shops']);
    expect(r.itemTopics.get('b')).toEqual(['shops', 'vienna']);
    expect(r.itemTopics.get('c')).toEqual(['shops']);
    expect(r.applied[0]!.summary).toBe('Merged “Pastries” into “Pastry shops”');
  });

  it('moves subtopics along and merges a subtopic with the same name', () => {
    const t = tree();
    t.topics.push(
      { id: 'trips', name: 'Trips', parentId: null },
      { id: 'vienna2', name: 'Vienna', parentId: 'trips' },
      { id: 'japan', name: 'Japan', parentId: 'trips' },
    );
    t.items.push({ id: 'h', topicIds: ['vienna2'] }, { id: 'i', topicIds: ['japan'] });
    const r = planTidy(t, [merge('trips', 'travel')], ids);
    expect(r.topics.get('japan')!.parentId).toBe('travel');
    expect(r.topics.has('vienna2')).toBe(false);
    expect(r.itemTopics.get('h')).toEqual(['vienna']);
    expect(r.removed.sort()).toEqual(['trips', 'vienna2']);
  });

  it('rejects unknown topics and merging a topic into itself', () => {
    const r = planTidy(tree(), [merge('x', 'books'), merge('books', 'books')], ids);
    expect(r.applied).toEqual([]);
    expect(r.rejected.map((x) => x.why)).toEqual([
      'topic not found',
      'a topic can’t be merged into itself',
    ]);
  });

  it('rejects a topic with subtopics merged into a subtopic', () => {
    const r = planTidy(tree(), [merge('travel', 'vienna')], ids);
    expect(r.rejected[0]!.why).toMatch(/own subtopic/);
    const t = tree();
    t.topics.push({ id: 'x', name: 'Europe', parentId: 'books' });
    const r2 = planTidy(t, [merge('travel', 'x')], ids);
    expect(r2.rejected[0]!.why).toMatch(/three levels/);
  });

  it('keeps same-named subtopics of different topics apart (FR-17)', () => {
    const t = tree();
    t.topics.push({ id: 'vienna2', name: 'Vienna', parentId: 'shops' });
    t.items.push({ id: 'h', topicIds: ['vienna2'] });
    const r = planTidy(t, [merge('vienna2', 'vienna'), merge('vienna2', 'books')], ids);
    expect(r.applied).toEqual([]);
    expect(r.rejected.map((x) => x.why)).toEqual([
      'subtopics of different topics are kept apart',
      'subtopics of different topics are kept apart',
    ]);
  });

  it('lets a subtopic merge into a sibling, and a top-level topic into a subtopic', () => {
    const t = tree();
    t.topics.push({ id: 'wien', name: 'Wien', parentId: 'travel' });
    t.items.push({ id: 'h', topicIds: ['wien'] });
    const r = planTidy(
      t,
      [merge('wien', 'vienna'), merge('stuffless', 'x'), merge('books', 'vienna')],
      ids,
    );
    expect(r.applied.map((a) => a.summary)).toEqual([
      'Merged “Wien” into “Vienna”',
      'Merged “Books” into “Vienna”',
    ]);
  });

  it('lets a subtopic merge into its parent (items move up)', () => {
    const r = planTidy(tree(), [merge('vienna', 'travel')], ids);
    expect(r.itemTopics.get('b')).toEqual(['pastries', 'travel']);
  });
});

describe('planTidy: split', () => {
  it('creates subtopics and moves the listed items; the rest stay', () => {
    const r = planTidy(
      tree(),
      [
        split('books', [
          { name: 'Novels', itemIds: ['d', 'e'] },
          { name: 'science books', itemIds: ['f', 'e', 'g', 'zzz'] },
        ]),
      ],
      ids,
    );
    expect(r.topics.get('books/Novels')).toMatchObject({ parentId: 'books', isNew: true });
    expect(r.topics.get('books/Science books')).toMatchObject({ name: 'Science books' });
    expect(r.itemTopics.get('d')).toEqual(['books/Novels']);
    expect(r.itemTopics.get('e')).toEqual(['books/Novels']); // first group wins
    expect(r.itemTopics.get('f')).toEqual(['books/Science books']);
    expect(r.itemTopics.get('g')).toEqual(['books/Science books']);
  });

  it('reuses an existing subtopic with the same name', () => {
    const r = planTidy(tree(), [split('travel', [{ name: 'vienna', itemIds: [] }])], ids);
    expect(r.rejected[0]!.why).toBe('no items to move');
    const t = tree();
    t.items.push({ id: 'h', topicIds: ['travel'] }, { id: 'h2', topicIds: ['travel'] });
    const r2 = planTidy(t, [split('travel', [{ name: 'Vienna', itemIds: ['h', 'h2'] }])], ids);
    expect(r2.itemTopics.get('h')).toEqual(['vienna']);
    expect([...r2.topics.values()].filter((x) => x.isNew)).toEqual([]);
  });

  it('skips a subtopic with fewer than 2 items', () => {
    const r = planTidy(
      tree(),
      [
        split('books', [
          { name: 'Novels', itemIds: ['d', 'e'] },
          { name: 'Poems', itemIds: ['f'] },
        ]),
      ],
      ids,
    );
    expect(r.itemTopics.get('f')).toEqual(['books']);
    expect(r.rejected[0]!.why).toBe('“Poems”: too few items');
  });

  it('rejects splitting a subtopic (would be three levels)', () => {
    const r = planTidy(tree(), [split('vienna', [{ name: 'Cafes', itemIds: ['b'] }])], ids);
    expect(r.rejected[0]!.why).toMatch(/top-level/);
    expect(r.itemTopics.get('b')).toEqual(['pastries', 'vienna']);
  });

  it('skips subtopics with non-English names', () => {
    const r = planTidy(
      tree(),
      [
        split('books', [
          { name: 'Romanzi e racconti', itemIds: ['d'] },
          { name: 'Bücher', itemIds: ['e'] },
        ]),
      ],
      ids,
    );
    expect(r.applied).toEqual([]);
    expect(r.rejected[0]!.why).toMatch(/not in English.*not plain English/);
  });
});

describe('planTidy: rename', () => {
  it('renames and title-cases', () => {
    const r = planTidy(tree(), [rename('books', 'reading list')], ids);
    expect(r.topics.get('books')!.name).toBe('Reading list');
  });

  it('rejects non-English names', () => {
    const r = planTidy(
      tree(),
      [rename('books', 'Libri'), rename('travel', 'Città'), rename('shops', 'Dolci di Napoli')],
      ids,
    );
    expect(r.applied).toEqual([]);
    expect(r.rejected.map((x) => x.why)).toEqual([
      'name is not in English',
      'name is not plain English',
      'name is not in English',
    ]);
  });

  it('rejects a name already used at the same level', () => {
    const r = planTidy(tree(), [rename('pastries', 'Pastry shop')], ids);
    expect(r.rejected[0]!.why).toMatch(/merge instead/);
  });

  it('rejects renaming a topic to one of its subtopics’ names', () => {
    const r = planTidy(tree(), [rename('travel', 'Vienna')], ids);
    expect(r.rejected[0]!.why).toBe('one of its subtopics has that name');
  });

  it('accepts English words that look like foreign ones', () => {
    const r = planTidy(tree(), [rename('books', 'E-commerce')], ids);
    expect(r.topics.get('books')!.name).toBe('E-commerce');
  });

  it('runs after merges: renaming a merged-away topic is rejected', () => {
    const r = planTidy(tree(), [rename('pastries', 'Cakes'), merge('pastries', 'shops')], ids);
    expect(r.applied.map((a) => a.op)).toEqual(['merge']);
    expect(r.rejected[0]!.why).toBe('topic not found');
  });
});

describe('checkResult', () => {
  it('throws when an item would lose all its topics', () => {
    const t = tree();
    const r = planTidy(t, [], ids);
    r.itemTopics.set('a', []);
    expect(() => checkResult(t, r)).toThrow(TidyError);
  });

  it('throws on a three-level tree', () => {
    const t = tree();
    const r = planTidy(t, [], ids);
    r.topics.set('deep', { id: 'deep', name: 'Deep', parentId: 'vienna', isNew: true });
    expect(() => checkResult(t, r)).toThrow(/three levels/);
  });

  it('throws when an item points at a removed topic', () => {
    const t = tree();
    const r = planTidy(t, [], ids);
    r.topics.delete('books');
    expect(() => checkResult(t, r)).toThrow(TidyError);
  });

  it('drops ids of topics that no longer exist', () => {
    const t = tree();
    t.items.push({ id: 'z', topicIds: ['gone', 'books'] });
    expect(planTidy(t, [], ids).itemTopics.get('z')).toEqual(['books']);
  });
});

describe('countTopics', () => {
  it('counts direct items, finds the newest, lists empty topics', () => {
    const t = tree();
    t.topics.push(
      { id: 'empty', name: 'Empty', parentId: null },
      { id: 'parent', name: 'Parent', parentId: null },
      { id: 'kid', name: 'Kid', parentId: 'parent' },
    );
    t.items.push({ id: 'k', topicIds: ['kid'] });
    const created = new Map([
      ['a', 5],
      ['b', 9],
      ['c', 7],
    ]);
    const { totals, empty } = countTopics(planTidy(t, [merge('pastries', 'shops')], ids), created);
    expect(totals.get('shops')).toEqual({ itemCount: 3, lastItemAt: 9 });
    expect(totals.get('travel')).toEqual({ itemCount: 0, lastItemAt: 0 });
    expect(empty.sort()).toEqual(['empty']); // travel and parent keep a subtopic with items
  });

  it('deletes a parent whose only subtopic is empty', () => {
    const t: Tree = {
      topics: [
        { id: 'p', name: 'P', parentId: null },
        { id: 'c', name: 'C', parentId: 'p' },
      ],
      items: [],
    };
    expect(countTopics(planTidy(t, [], ids), new Map()).empty.sort()).toEqual(['c', 'p']);
  });
});

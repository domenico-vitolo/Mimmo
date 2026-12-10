import { describe, expect, it } from 'vitest';
import type { ItemType } from '@mimmo/shared/types/item';
import { filterOf, groupLibrary, type GroupItem, type GroupTopic } from './groupLibrary';

const item = (id: string, type: ItemType, topicIds: string[], at: number | null): GroupItem => ({
  id,
  type,
  topicIds,
  createdAt: at === null ? null : { toMillis: () => at },
});
const topic = (id: string, name: string, lastItemAt: number, parentId: string | null = null) => ({
  id,
  name,
  parentId,
  lastItemAt,
});

// Pastry shops (top) › Vienna; Travel (top) › Vienna; Books (top, older).
const topics: GroupTopic[] = [
  topic('books', 'Books', 100),
  topic('pastry', 'Pastry shops', 200),
  topic('pastryVienna', 'Vienna', 500, 'pastry'),
  topic('travel', 'Travel', 300),
  topic('travelVienna', 'Vienna', 400, 'travel'),
];
const items = [
  item('reel', 'instagram_reel', ['pastryVienna', 'travelVienna'], 50),
  item('note', 'note', ['pastry'], 40),
  item('book', 'image', ['books'], 30),
  item('new', 'link', [], null),
  item('failed', 'pdf', [], 10),
  item('orphan', 'note', ['deletedTopic'], 20),
];

const ids = (list: GroupItem[]) => list.map((i) => i.id);

describe('groupLibrary', () => {
  it('Not sorted yet holds items with no known topic, newest first', () => {
    expect(ids(groupLibrary(items, topics).unsorted)).toEqual(['new', 'orphan', 'failed']);
  });

  it('sections ordered by their latest item (subtopics included)', () => {
    const view = groupLibrary(items, topics);
    expect(view.sections.map((s) => s.topic.id)).toEqual(['pastry', 'travel', 'books']);
  });

  it('topic items, Topic / Subtopic sub-sections, counts of distinct items', () => {
    const [pastry, travel] = groupLibrary(items, topics).sections;
    expect(ids(pastry!.items)).toEqual(['note']);
    expect(pastry!.subs.map((s) => [s.topic.id, ids(s.items)])).toEqual([
      ['pastryVienna', ['reel']],
    ]);
    expect(pastry!.count).toBe(2);
    expect(travel!.items).toEqual([]);
    expect(travel!.count).toBe(1);
  });

  it('an item in several topics appears under each', () => {
    const view = groupLibrary(items, topics);
    const all = view.sections.flatMap((s) => [...s.items, ...s.subs.flatMap((x) => x.items)]);
    expect(ids(all).filter((id) => id === 'reel')).toHaveLength(2);
  });

  it('items newest first inside a section', () => {
    const more = [
      ...items,
      item('note2', 'note', ['pastry'], 45),
      item('note0', 'note', ['pastry'], 5),
    ];
    expect(ids(groupLibrary(more, topics).sections[0]!.items)).toEqual(['note2', 'note', 'note0']);
  });

  it('a type filter keeps the grouping and hides empty sections', () => {
    const reels = groupLibrary(items, topics, 'reels');
    expect(reels.sections.map((s) => s.topic.id)).toEqual(['pastry', 'travel']);
    expect(reels.sections[0]!.items).toEqual([]);
    expect(reels.sections[0]!.count).toBe(1);
    expect(reels.unsorted).toEqual([]);
    expect(reels.empty).toBeNull();
  });

  it('a filter hides empty sub-sections too', () => {
    const notes = groupLibrary(items, topics, 'notes');
    expect(notes.sections.map((s) => s.topic.id)).toEqual(['pastry']);
    expect(notes.sections[0]!.subs).toEqual([]);
    expect(ids(notes.unsorted)).toEqual(['orphan']);
  });

  it('empty states: nothing saved, nothing of this type', () => {
    expect(groupLibrary([], topics).empty).toBe('library');
    expect(groupLibrary(items, topics, 'youtube')).toEqual({
      unsorted: [],
      sections: [],
      empty: 'filter',
    });
  });

  it('a subtopic whose parent is gone becomes a top-level section', () => {
    const view = groupLibrary([item('x', 'note', ['sub'], 1)], [topic('sub', 'Naples', 9, 'gone')]);
    expect(view.sections.map((s) => [s.topic.name, ids(s.items)])).toEqual([['Naples', ['x']]]);
  });

  it('unknown ?type= values mean All', () => {
    expect(filterOf('reels')).toBe('reels');
    expect(filterOf('bogus')).toBe('all');
    expect(filterOf(null)).toBe('all');
  });
});

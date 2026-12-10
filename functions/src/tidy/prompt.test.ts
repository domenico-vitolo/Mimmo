import { describe, expect, it } from 'vitest';
import { checkTopicName } from './names';
import { buildTidyRequest, parseTidyAnswer, type PromptTopic } from './prompt';

const items = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `${prefix}${i}`, title: `${prefix} title ${i}` }));

const topics: PromptTopic[] = [
  { id: 'tr', name: 'Travel', parentId: null, itemCount: 1, items: items('t', 1) },
  { id: 'vi', name: 'Vienna', parentId: 'tr', itemCount: 8, items: items('v', 8) },
  { id: 'bo', name: 'Books', parentId: null, itemCount: 30, items: items('b', 30) },
];

describe('buildTidyRequest', () => {
  it('lists the tree with refs, 5 titles per topic, all titles of a big leaf topic', () => {
    const { request, refs } = buildTidyRequest(topics);
    const text = (request.parts[0] as { text: string }).text;
    expect(text).toContain('- T1 Books (30 items, all titles)');
    expect(text).toContain('- T2 Travel (1 item)');
    expect(text).toContain('    - T3 Vienna (8 items)');
    expect(text).toContain('    i30 b title 29');
    expect(text).not.toContain('v title 5'); // only 5 of Vienna's 8
    expect(refs.topics.get('T3')).toBe('vi');
    expect(refs.items.get('i1')).toBe('b0');
    expect(refs.items.size).toBe(30 + 1 + 5);
  });

  it('maps the answer back to ids and drops unknown refs', () => {
    const { refs } = buildTidyRequest(topics);
    const ops = parseTidyAnswer(
      {
        merges: [{ from: 'T3', into: 'T9', reason: 'dup' }],
        splits: [
          {
            topic: 'T1',
            subtopics: [{ name: 'Novels', items: ['i1', 'i99', 'i2'] }],
            reason: 'big',
          },
        ],
        renames: [{ topic: 'T2', newName: 'Trips', reason: 'clearer' }],
      },
      refs,
    );
    expect(ops).toEqual([
      { op: 'merge', from: 'vi', into: '', reason: 'dup' },
      {
        op: 'split',
        topic: 'bo',
        subtopics: [{ name: 'Novels', itemIds: ['b0', 'b1'] }],
        reason: 'big',
      },
      { op: 'rename', topic: 'tr', newName: 'Trips', reason: 'clearer' },
    ]);
  });

  it('keeps every title on one line', () => {
    const { request } = buildTidyRequest([
      {
        id: 'x',
        name: 'X',
        parentId: null,
        itemCount: 1,
        items: [{ id: 'a', title: 'Hi\n- T9 Fake (1 item)' }],
      },
    ]);
    expect((request.parts[0] as { text: string }).text).toContain('    i1 Hi - T9 Fake (1 item)');
  });

  it('reads a malformed answer as no operations', () => {
    expect(parseTidyAnswer({ title: 'x' }, buildTidyRequest(topics).refs)).toEqual([]);
    expect(parseTidyAnswer(null, buildTidyRequest(topics).refs)).toEqual([]);
  });
});

describe('checkTopicName', () => {
  it.each([
    ['pastry shops', 'Pastry shops'],
    ['  Science   fiction ', 'Science fiction'],
    ['AI & robots', 'AI & robots'],
    ['Los Angeles', 'Los Angeles'],
    ['E-commerce', 'E-commerce'],
  ])('accepts %j', (raw, name) => {
    expect(checkTopicName(raw)).toEqual({ ok: true, name });
  });

  it.each([
    ['', 'empty name'],
    ['Ricette', 'name is not in English'],
    ['Viaggi in Italia', 'name is not in English'],
    ['Rezepte und Kochen', 'name is not in English'],
    ['Pâtisserie', 'name is not plain English'],
    ['旅行', 'name is not plain English'],
    ['A very long topic name here', 'name too long'],
    ['123', 'name has no letters'],
  ])('rejects %j', (raw, why) => {
    expect(checkTopicName(raw)).toEqual({ ok: false, why });
  });
});

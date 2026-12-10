import { describe, expect, it } from 'vitest';
import { SOURCES_DELIMITER, SourcesSplitter, parseSources } from './sourcesSplitter';

/** Feeds `text` in pieces of `size` and returns everything shown plus the end result. */
function feed(text: string, size: number) {
  const s = new SourcesSplitter();
  let shown = '';
  for (let i = 0; i < text.length; i += size) shown += s.push(text.slice(i, i + size));
  const end = s.end();
  return { shown: shown + end.rest, ...end };
}

const FULL = `Yes — **Café Demel** in Vienna.\n${SOURCES_DELIMITER}\n{"match":"direct","sources":["S1"]}`;

describe('SourcesSplitter', () => {
  it('never shows the delimiter or the JSON, whatever the chunk size', () => {
    for (let size = 1; size <= FULL.length; size++) {
      const r = feed(FULL, size);
      expect(r.shown, `chunk size ${size}`).toBe('Yes — **Café Demel** in Vienna.\n');
      expect(r.answer).toBe('Yes — **Café Demel** in Vienna.');
      expect(r.tail).toContain('"sources":["S1"]');
    }
  });

  it('holds back a partial delimiter split across chunks, then releases it if it was not one', () => {
    const s = new SourcesSplitter();
    expect(s.push('Use <<')).toBe('Use ');
    expect(s.push('<SOU')).toBe('');
    expect(s.push('P is fine')).toBe('<<<SOUP is fine');
    expect(s.end()).toEqual({ rest: '', answer: 'Use <<<SOUP is fine', tail: null });
  });

  it('shows held-back text at the end when there is no delimiter', () => {
    const r = feed('Nothing saved on this. <<', 4);
    expect(r.shown).toBe('Nothing saved on this. <<');
    expect(r.tail).toBeNull();
  });

  it('a JSON line without the delimiter is not saved as answer text', () => {
    const r = feed('Yes, one.\n{"match":"direct","sources":["S1"]}', 6);
    expect(r.answer).toBe('Yes, one.');
    expect(r.tail).toBe('{"match":"direct","sources":["S1"]}');
  });

  it('ignores text after the delimiter', () => {
    const s = new SourcesSplitter();
    s.push(`Hi${SOURCES_DELIMITER}{"match"`);
    expect(s.push(':"none"}')).toBe('');
    expect(s.end().tail).toBe('{"match":"none"}');
  });
});

describe('parseSources', () => {
  const refs = new Map([
    ['S1', 'item1'],
    ['S2', 'item2'],
    ['S3', 'item3'],
  ]);

  it('maps refs to item ids in order and drops invented ones', () => {
    expect(
      parseSources('\n{"match":"direct","sources":["S2","S9","S1","S2","abc"]}', refs, 3),
    ).toEqual({ match: 'direct', sources: ['item2', 'item1'], closest: [] });
  });

  it('accepts code fences, brackets and lowercase refs', () => {
    const tail = '\n```json\n{"match":"direct","sources":["[s3]"," S1 "]}\n```';
    expect(parseSources(tail, refs, 3).sources).toEqual(['item3', 'item1']);
  });

  it('match none: no sources, at most `maxClosest` closest', () => {
    const tail = '{"match":"none","sources":["S1"],"closest":["S1","S2","S3"]}';
    expect(parseSources(tail, refs, 2)).toEqual({
      match: 'none',
      sources: [],
      closest: ['item1', 'item2'],
    });
  });

  it('broken or missing JSON → a direct answer with no sources', () => {
    expect(parseSources('{"match":', refs, 3)).toEqual({
      match: 'direct',
      sources: [],
      closest: [],
    });
    expect(parseSources(null, refs, 3)).toEqual({ match: 'direct', sources: [], closest: [] });
    expect(parseSources('{"sources":"S1"}', refs, 3).sources).toEqual([]);
  });
});

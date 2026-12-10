import { describe, expect, it } from 'vitest';
import { clampTitle, parseGeneration } from './schema';

const good = {
  title: '  Café Demel, Vienna ',
  summary: 'A classic Viennese café.',
  language: 'DE',
  entities: [
    { kind: 'place', name: 'Café Demel', details: 'Vienna' },
    { kind: 'spaceship', name: 'X', details: null },
    { kind: 'book', name: '', details: null },
  ],
  searchTerms: ['konditorei', ' ', 'pasticceria'],
  topics: [
    { topic: 'Pastry shops', subtopic: 'Vienna' },
    { topic: 'Pastry shops', subtopic: 'Vienna' },
    { topic: 'Travel', subtopic: 'travel' },
    { topic: 'Food', subtopic: null },
    { topic: 'Extra', subtopic: null },
  ],
};

describe('parseGeneration', () => {
  it('trims, fixes entity kinds, drops duplicates and caps topics at 3', () => {
    expect(parseGeneration(good)).toEqual({
      title: 'Café Demel, Vienna',
      summary: 'A classic Viennese café.',
      language: 'de',
      entities: [
        { kind: 'place', name: 'Café Demel', details: 'Vienna' },
        { kind: 'other', name: 'X' },
      ],
      searchTerms: ['konditorei', 'pasticceria'],
      topics: [
        { topic: 'Pastry shops', subtopic: 'Vienna' },
        { topic: 'Travel', subtopic: null },
        { topic: 'Food', subtopic: null },
      ],
    });
  });

  it('rejects answers without a title, summary or topic', () => {
    expect(() => parseGeneration({ ...good, title: '' })).toThrow();
    expect(() => parseGeneration({ ...good, summary: 3 })).toThrow();
    expect(() => parseGeneration({ ...good, topics: [] })).toThrow();
    expect(() => parseGeneration(null)).toThrow();
  });

  it('leaves out a language that is not a code', () => {
    expect(parseGeneration({ ...good, language: 'Italian' }).language).toBeUndefined();
  });
});

describe('clampTitle', () => {
  it('cuts long titles at a word boundary', () => {
    const t = clampTitle('word '.repeat(30).trim());
    expect(t.length).toBeLessThanOrEqual(80);
    expect(t.endsWith('word…')).toBe(true);
    expect(clampTitle('short')).toBe('short');
  });
});

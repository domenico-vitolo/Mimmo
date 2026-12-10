import { describe, expect, it } from 'vitest';
import { questionTerms, questionWords } from './query';

describe('questionWords', () => {
  it('drops English stop-words and "ask Mimmo" phrasing', () => {
    expect(questionWords('Recall me if I have some good pastry shops saved')).toEqual([
      'pastry',
      'shops',
    ]);
  });

  it('drops Italian stop-words, accents and elisions', () => {
    expect(questionWords("Ricordami le pasticcerie che ho salvato all'Aquila, perché?")).toEqual([
      'pasticcerie',
      'aquila',
    ]);
  });

  it('keeps meaningful words like "thoughts" and "god"', () => {
    expect(questionWords('Recall my thoughts about god')).toEqual(['thoughts', 'god']);
  });
});

describe('questionTerms', () => {
  it('adds singular forms and two-word phrases', () => {
    expect(questionTerms('good pastry shops', 30)).toEqual([
      'pastry',
      'shops',
      'shop',
      'pastry shops',
      'pastry shop',
    ]);
  });

  it('never returns more than the limit (Firestore allows 30)', () => {
    const long = Array.from({ length: 40 }, (_, i) => `word${i}x`).join(' ');
    expect(questionTerms(long, 30)).toHaveLength(30);
  });

  it('returns nothing for a question made only of stop-words', () => {
    expect(questionTerms('what do I have?', 30)).toEqual([]);
  });
});

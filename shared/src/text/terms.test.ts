import { describe, expect, it } from 'vitest';
import { buildSearchTerms, normaliseTerm, topicKey } from './terms';

describe('normaliseTerm', () => {
  it('lowercases, drops accents and punctuation', () => {
    expect(normaliseTerm('  Café  Demel! ')).toBe('cafe demel');
    expect(normaliseTerm('Pâtisserie')).toBe('patisserie');
    expect(normaliseTerm('«Città»')).toBe('citta');
    expect(normaliseTerm("l'aquila")).toBe("l'aquila");
    expect(normaliseTerm('---')).toBe('');
  });
});

describe('topicKey', () => {
  it('matches singular and plural, case and accents', () => {
    expect(topicKey('Pastry shops')).toBe(topicKey('pastry shop'));
    expect(topicKey('Pastries')).toBe(topicKey('Pastry'));
    expect(topicKey('Bakeries')).toBe('bakery');
    expect(topicKey('Churches')).toBe('church');
    expect(topicKey('Business')).toBe('business');
    expect(topicKey('Café')).toBe('cafe');
    expect(topicKey('Self-help')).toBe('self help');
  });
});

describe('buildSearchTerms', () => {
  it('normalises, de-duplicates, adds entity names and caps the count', () => {
    expect(
      buildSearchTerms(['Konditorei', 'konditorei', 'Pasticceria'], ['Café Demel'], 40),
    ).toEqual(['konditorei', 'pasticceria', 'cafe demel']);
    const many = Array.from({ length: 50 }, (_, i) => `t${i}`);
    expect(buildSearchTerms(many, ['x'], 40)).toHaveLength(40);
    expect(buildSearchTerms(['', '!!'], [], 40)).toEqual([]);
  });
});

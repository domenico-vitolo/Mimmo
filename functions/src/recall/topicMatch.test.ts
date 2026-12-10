import { describe, expect, it } from 'vitest';
import { topicKey } from '@mimmo/shared/text/terms';
import { matchTopics } from './topicMatch';

const t = (id: string, name: string, parentId: string | null = null) => ({
  id,
  nameKey: topicKey(name),
  parentId,
});
const topics = [
  t('food', 'Food'),
  t('pastry', 'Pastry shops'),
  t('recipes', 'Recipes', 'food'),
  t('vienna', 'Vienna', 'pastry'),
  t('faith', 'Faith'),
  t('notes', 'Notes'),
  t('todo', 'Things to do in Rome'),
];

describe('matchTopics', () => {
  it('matches multi-word topics by all their words, plural or singular', () => {
    expect(matchTopics('Recall me if I have some good pastry shops saved', topics)).toEqual([
      'pastry',
      'vienna',
    ]);
    expect(matchTopics('any pastry shop?', topics)).toEqual(['pastry', 'vienna']);
  });

  it('needs every word of the topic', () => {
    expect(matchTopics('pastry ideas', topics)).toEqual([]);
  });

  it('ignores stop-words in topic names', () => {
    expect(matchTopics('what can I do in Rome?', topics)).toEqual(['todo']);
  });

  it('brings subtopics along with a matched parent', () => {
    expect(matchTopics('food ideas', topics)).toEqual(['food', 'recipes']);
  });

  it('matches across case and accents, and finds nothing without topic words', () => {
    expect(matchTopics('FAÌTH', topics)).toEqual(['faith']);
    expect(matchTopics('what do I have?', topics)).toEqual([]);
  });
});

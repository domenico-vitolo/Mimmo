import { config } from '@mimmo/shared/config';
import { isStopWord, questionWords } from '@mimmo/shared/text/query';
import { singular } from '@mimmo/shared/text/terms';

export interface TopicRef {
  id: string;
  nameKey: string;
  parentId: string | null;
}

/**
 * Topics named in the question (TDD §9.1 step 4): every word of the topic's `nameKey`
 * that isn't a stop-word is among the question's words (singular forms). A matched topic brings its
 * subtopics along, since items carry their deepest topic.
 */
export function matchTopics(question: string, topics: TopicRef[]): string[] {
  const words = new Set(questionWords(question).map(singular));
  const hit = topics.filter((t) => {
    // Stop-words are gone from the question, so they can't be required from the topic.
    const key = t.nameKey.split(' ').filter((w) => w && !isStopWord(w));
    return key.length > 0 && key.every((w) => words.has(w));
  });
  const ids = new Set(hit.map((t) => t.id));
  for (const t of topics) if (t.parentId && ids.has(t.parentId)) ids.add(t.id);
  return [...ids].slice(0, config.recallMaxTerms);
}

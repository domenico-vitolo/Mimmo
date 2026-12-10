import { FieldValue, type Timestamp } from 'firebase-admin/firestore';
import { config } from '@mimmo/shared/config';
import { questionTerms } from '@mimmo/shared/text/query';
import { db } from '../lib/admin';
import type { Gemini } from '../lib/gemini';
import { loadTopics, type KnownTopic } from '../processing/topics';
import { fuseRanks } from './fusion';
import { matchTopics } from './topicMatch';

const index = () => db.collection('itemIndex');

/** Query embedding format of gemini-embedding-2 (M4 note; items use `title: … | text: …`). */
export const queryEmbeddingText = (text: string) => `task: search result | query: ${text}`;

/** Step 2 — by meaning: nearest embeddings, cosine (TDD §9.1). */
async function byMeaning(gemini: Gemini, text: string): Promise<string[]> {
  const vector = await gemini.embed(queryEmbeddingText(text));
  const snap = await index()
    .findNearest({
      vectorField: 'embedding',
      queryVector: FieldValue.vector(vector),
      limit: config.recallRouteTop,
      distanceMeasure: 'COSINE',
      distanceResultField: 'distance',
    })
    .get();
  return snap.docs.map((d) => d.id);
}

/**
 * Step 3 — by words: `searchTerms array-contains-any`, ranked by how many question
 * terms each item shares, then newest first (Firestore itself returns them unranked).
 */
async function byWords(text: string): Promise<string[]> {
  const terms = questionTerms(text, config.recallMaxTerms);
  if (!terms.length) return [];
  const snap = await index()
    .where('searchTerms', 'array-contains-any', terms)
    .select('searchTerms', 'createdAt')
    .limit(config.recallRouteScan)
    .get();
  const wanted = new Set(terms);
  return snap.docs
    .map((d) => ({
      id: d.id,
      hits: ((d.get('searchTerms') as string[] | undefined) ?? []).filter((t) => wanted.has(t))
        .length,
      at: (d.get('createdAt') as Timestamp | undefined)?.toMillis() ?? 0,
    }))
    .sort((a, b) => b.hits - a.hits || b.at - a.at)
    .slice(0, config.recallRouteTop)
    .map((e) => e.id);
}

let topicCache: { at: number; topics: KnownTopic[] } | null = null;

/** The topic list, cached per instance (TDD §9.1 step 4). */
async function cachedTopics(now: number): Promise<KnownTopic[]> {
  if (!topicCache || now - topicCache.at > config.topicCacheMs) {
    topicCache = { at: now, topics: await loadTopics() };
  }
  return topicCache.topics;
}

/** Test hook: forget the cached topic list. */
export function clearTopicCache(): void {
  topicCache = null;
}

/** Step 4 — by topic/name: items in a topic the question names, newest first. */
async function byTopic(text: string, now: number): Promise<string[]> {
  const topicIds = matchTopics(text, await cachedTopics(now));
  if (!topicIds.length) return [];
  const snap = await index()
    .where('topicIds', 'array-contains-any', topicIds)
    .select('createdAt')
    .limit(config.recallRouteScan)
    .get();
  return snap.docs
    .map((d) => ({ id: d.id, at: (d.get('createdAt') as Timestamp | undefined)?.toMillis() ?? 0 }))
    .sort((a, b) => b.at - a.at)
    .slice(0, config.recallRouteTop)
    .map((e) => e.id);
}

/** What a follow-up adds to retrieval (TDD §9.1 steps 1 and 5). */
export interface FollowUp {
  previousQuestion?: string;
  previousSources: string[];
}

/**
 * Retrieval (TDD §9.1): the retrieval text is the question, plus the previous
 * question on a follow-up (the new one first, so its words win the 30-term cap);
 * the three routes run together, reciprocal rank fusion picks the top candidates,
 * and the previous answer's sources are always added after them, so "show me the
 * second note in full" can be answered.
 */
export async function retrieve(
  gemini: Gemini,
  question: string,
  followUp: FollowUp = { previousSources: [] },
  now = Date.now(),
): Promise<string[]> {
  const text = followUp.previousQuestion ? `${question}\n${followUp.previousQuestion}` : question;
  const [meaning, words, topic] = await Promise.all([
    byMeaning(gemini, text),
    byWords(text),
    byTopic(text, now),
  ]);
  const fused = fuseRanks([meaning, words, topic], config.rrfK, config.recallCandidates);
  return [...new Set([...fused, ...followUp.previousSources])];
}

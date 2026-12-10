import { createHash } from 'node:crypto';
import { FieldValue, type Transaction } from 'firebase-admin/firestore';
import { config } from '@mimmo/shared/config';
import { topicKey } from '@mimmo/shared/text/terms';
import { db } from '../lib/admin';
import type { PromptTopic } from './prompt';
import type { TopicPair } from './schema';

/** `topics/{topicId}` as stored (TDD §5.4). */
export interface TopicDoc {
  name: string;
  nameKey: string;
  parentId: string | null;
  itemCount: number;
  lastItemAt?: unknown;
}

export interface KnownTopic extends TopicDoc {
  id: string;
}

const topics = () => db.collection('topics');

/** All topics (a personal library has few). Inside a transaction when `tx` is given. */
export async function loadTopics(tx?: Transaction): Promise<KnownTopic[]> {
  const snap = tx ? await tx.get(topics()) : await topics().get();
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as TopicDoc) }));
}

/** A new topic's id: hash of parent + name key (shared by processing and the tidy-up). */
export function topicDocId(parentId: string | null, name: string): string {
  return createHash('sha256')
    .update(`${parentId ?? ''}|${topicKey(name)}`)
    .digest('hex')
    .slice(0, 20);
}

/** The topic list for the prompt: names with their parent's name. */
export function promptTopics(known: KnownTopic[]): PromptTopic[] {
  const byId = new Map(known.map((t) => [t.id, t]));
  return known.map((t) => ({
    name: t.name,
    parent: t.parentId ? (byId.get(t.parentId)?.name ?? null) : null,
  }));
}

/**
 * Topic assignment (TDD §7.3), inside the item's final transaction (after all reads):
 * match each pair by `nameKey`, create what's missing (max 2 levels), give the item the
 * deepest topic of each pair, and move `itemCount`/`lastItemAt` for topics joined or left.
 */
export function assignTopics(
  tx: Transaction,
  known: KnownTopic[],
  pairs: TopicPair[],
  previous: string[],
): string[] {
  const all = [...known];
  const find = (name: string, parentId: string | null) => {
    const key = topicKey(name);
    return all.find((t) => t.nameKey === key && t.parentId === parentId);
  };
  const ensure = (name: string, parentId: string | null): KnownTopic => {
    const found = find(name, parentId);
    if (found) return found;
    // Id from parent + key: two runs creating the same topic at once collide on
    // `create` (one retries and finds it) instead of making two "Travel" sections.
    // A renamed topic (M9) may hold that id already: then a random id.
    const id = topicDocId(parentId, name);
    const ref = all.some((t) => t.id === id) ? topics().doc() : topics().doc(id);
    const created: KnownTopic = {
      id: ref.id,
      name,
      nameKey: topicKey(name),
      parentId,
      itemCount: 0,
    };
    tx.create(ref, {
      name,
      nameKey: created.nameKey,
      parentId,
      itemCount: 0,
      lastItemAt: FieldValue.serverTimestamp(),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    all.push(created);
    return created;
  };

  const ids: string[] = [];
  for (const { topic, subtopic } of pairs) {
    if (!topicKey(topic)) continue;
    const parent = ensure(topic, null);
    const leaf = subtopic && topicKey(subtopic) ? ensure(subtopic, parent.id) : parent;
    if (!ids.includes(leaf.id)) ids.push(leaf.id);
  }
  const next = ids.slice(0, config.maxTopicsPerItem);

  const joined = next.filter((id) => !previous.includes(id));
  const left = previous.filter((id) => !next.includes(id) && known.some((t) => t.id === id));
  for (const id of joined) {
    tx.update(topics().doc(id), {
      itemCount: FieldValue.increment(1),
      lastItemAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  }
  for (const id of left) {
    tx.update(topics().doc(id), {
      itemCount: FieldValue.increment(-1),
      updatedAt: FieldValue.serverTimestamp(),
    });
  }
  return next;
}

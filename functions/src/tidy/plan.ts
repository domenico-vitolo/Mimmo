import { config } from '@mimmo/shared/config';
import { topicKey } from '@mimmo/shared/text/terms';
import { checkTopicName } from './names';

/** A topic as the tidy-up sees it (TDD §5.4). */
export interface TreeTopic {
  id: string;
  name: string;
  parentId: string | null;
}

/** An item: only its topics matter here. */
export interface TreeItem {
  id: string;
  topicIds: string[];
}

export interface Tree {
  topics: TreeTopic[];
  items: TreeItem[];
}

/** One change the model asked for, with ids already mapped back from T1/i1 refs (TDD §8 step 2). */
export type TidyOp =
  | { op: 'merge'; from: string; into: string; reason: string }
  | { op: 'rename'; topic: string; newName: string; reason: string }
  | {
      op: 'split';
      topic: string;
      subtopics: { name: string; itemIds: string[] }[];
      reason: string;
    };

export interface PlanTopic extends TreeTopic {
  isNew: boolean;
}

/** What a run changed, in words, for `tidyLog`. */
export interface AppliedChange {
  op: TidyOp['op'];
  summary: string;
  reason: string;
}

export interface Rejected {
  op: TidyOp['op'];
  summary: string;
  why: string;
}

export interface TidyResult {
  /** Every topic after the run (merged-away ones removed). */
  topics: Map<string, PlanTopic>;
  /** Every item's topics after the run. */
  itemTopics: Map<string, string[]>;
  /** Topics merged away (to delete). */
  removed: string[];
  applied: AppliedChange[];
  rejected: Rejected[];
}

/** A run that would break the tree: nothing is written (TDD §8 step 4). */
export class TidyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TidyError';
  }
}

export interface IdMaker {
  /** The id a new topic would get (`topicDocId`); `random` when that one is taken. */
  preferred(parentId: string, name: string): string;
  random(): string;
}

const quote = (s: string) => `“${s}”`;

/**
 * Applies the model's operations to a copy of the tree, in a fixed order (merges,
 * splits, renames), each checked against the state left by the ones before it.
 * A bad operation is skipped with a reason; the good ones still apply. The result
 * is then checked as a whole (`checkResult`), which throws if anything is off.
 */
export function planTidy(tree: Tree, ops: TidyOp[], ids: IdMaker): TidyResult {
  const topics = new Map<string, PlanTopic>(tree.topics.map((t) => [t.id, { ...t, isNew: false }]));
  // Ids of topics that no longer exist are dropped here (cleaned on write).
  const itemTopics = new Map(
    tree.items.map((i) => [
      i.id,
      i.topicIds.filter((id, n, all) => topics.has(id) && all.indexOf(id) === n),
    ]),
  );
  const taken = new Set(tree.topics.map((t) => t.id));
  const removed: string[] = [];
  const applied: AppliedChange[] = [];
  const rejected: Rejected[] = [];

  const nameOf = (id: string) => topics.get(id)?.name ?? '?';
  const children = (id: string) => [...topics.values()].filter((t) => t.parentId === id);
  const sibling = (parentId: string | null, key: string, except?: string) =>
    [...topics.values()].find(
      (t) => t.parentId === parentId && t.id !== except && topicKey(t.name) === key,
    );
  /** Replaces `from` with `to` in one item's topics (no duplicates). */
  const moveItem = (itemId: string, from: string, to: string) => {
    const list = itemTopics.get(itemId);
    if (!list?.includes(from)) return;
    const next = list.map((t) => (t === from ? to : t));
    itemTopics.set(
      itemId,
      next.filter((t, i) => next.indexOf(t) === i),
    );
  };
  const moveAll = (from: string, to: string) => {
    for (const id of itemTopics.keys()) moveItem(id, from, to);
  };
  /** Moves `from`'s items and subtopics into `into`, then removes `from`. */
  const absorb = (from: string, into: string) => {
    moveAll(from, into);
    const target = topics.get(into)!;
    for (const child of children(from)) {
      const same =
        topicKey(child.name) === topicKey(target.name)
          ? target
          : sibling(into, topicKey(child.name));
      if (same) absorb(child.id, same.id);
      else child.parentId = into;
    }
    if (!topics.get(from)!.isNew) removed.push(from);
    topics.delete(from);
  };

  const order = { merge: 0, split: 1, rename: 2 } as const;
  const sorted = [...ops].sort((a, b) => order[a.op] - order[b.op]);

  for (const op of sorted) {
    if (op.op === 'merge') {
      const summary = `Merge ${quote(nameOf(op.from))} into ${quote(nameOf(op.into))}`;
      const reject = (why: string) => rejected.push({ op: 'merge', summary, why });
      const from = topics.get(op.from);
      const into = topics.get(op.into);
      if (!from || !into) {
        reject('topic not found');
        continue;
      }
      if (from.id === into.id) {
        reject('a topic can’t be merged into itself');
        continue;
      }
      if (into.parentId === from.id) {
        reject('a topic can’t be merged into its own subtopic');
        continue;
      }
      if (from.parentId !== null && into.parentId !== from.parentId && into.id !== from.parentId) {
        // FR-17: "Pastry shops › Vienna" and "Travel › Vienna" are meant to coexist.
        reject('subtopics of different topics are kept apart');
        continue;
      }
      if (children(from.id).length > 0 && into.parentId !== null) {
        reject('its subtopics would end up three levels deep');
        continue;
      }
      absorb(from.id, into.id);
      applied.push({
        op: 'merge',
        summary: `Merged ${quote(from.name)} into ${quote(into.name)}`,
        reason: op.reason,
      });
      continue;
    }

    if (op.op === 'split') {
      const topic = topics.get(op.topic);
      const summary = `Split ${quote(topic?.name ?? '?')}`;
      const reject = (why: string) => rejected.push({ op: 'split', summary, why });
      if (!topic) {
        reject('topic not found');
        continue;
      }
      if (topic.parentId !== null) {
        reject('only top-level topics can be split (two levels at most)');
        continue;
      }
      const direct = new Set(
        [...itemTopics].filter(([, list]) => list.includes(topic.id)).map(([id]) => id),
      );
      const used = new Set<string>();
      const groups: { name: string; key: string; itemIds: string[] }[] = [];
      const skipped: string[] = [];
      for (const sub of op.subtopics) {
        const name = checkTopicName(sub.name);
        if (!name.ok) {
          skipped.push(`${quote(String(sub.name))}: ${name.why}`);
          continue;
        }
        const key = topicKey(name.name);
        if (key === topicKey(topic.name)) {
          skipped.push(`${quote(name.name)}: same as the topic`);
          continue;
        }
        const itemIds = sub.itemIds.filter((id) => direct.has(id) && !used.has(id));
        if (itemIds.length < config.tidyMinSubtopicItems) {
          if (itemIds.length) skipped.push(`${quote(name.name)}: too few items`);
          continue;
        }
        itemIds.forEach((id) => used.add(id));
        const group = groups.find((g) => g.key === key);
        if (group) group.itemIds.push(...itemIds);
        else groups.push({ name: name.name, key, itemIds });
      }
      if (groups.length === 0) {
        reject(skipped.length ? `no usable subtopic (${skipped.join('; ')})` : 'no items to move');
        continue;
      }
      const made: string[] = [];
      for (const g of groups) {
        let sub = sibling(topic.id, g.key);
        if (!sub) {
          let id = ids.preferred(topic.id, g.name);
          if (taken.has(id)) id = ids.random();
          if (taken.has(id)) throw new TidyError(`no free id for topic ${quote(g.name)}`);
          taken.add(id);
          sub = { id, name: g.name, parentId: topic.id, isNew: true };
          topics.set(id, sub);
        }
        for (const itemId of g.itemIds) moveItem(itemId, topic.id, sub.id);
        made.push(`${quote(sub.name)} (${g.itemIds.length})`);
      }
      applied.push({
        op: 'split',
        summary: `Split ${quote(topic.name)} into ${made.join(', ')}`,
        reason: op.reason,
      });
      for (const s of skipped) {
        rejected.push({ op: 'split', summary: `Subtopic of ${quote(topic.name)}`, why: s });
      }
      continue;
    }

    const topic = topics.get(op.topic);
    const summary = `Rename ${quote(topic?.name ?? '?')} to ${quote(String(op.newName))}`;
    const reject = (why: string) => rejected.push({ op: 'rename', summary, why });
    if (!topic) {
      reject('topic not found');
      continue;
    }
    const name = checkTopicName(op.newName);
    if (!name.ok) {
      reject(name.why);
      continue;
    }
    if (name.name === topic.name) continue;
    if (sibling(topic.parentId, topicKey(name.name), topic.id)) {
      reject('another topic at the same level has that name (merge instead)');
      continue;
    }
    if (topic.parentId && topicKey(name.name) === topicKey(nameOf(topic.parentId))) {
      reject('a subtopic can’t have its parent’s name');
      continue;
    }
    if (children(topic.id).some((c) => topicKey(c.name) === topicKey(name.name))) {
      reject('one of its subtopics has that name');
      continue;
    }
    applied.push({
      op: 'rename',
      summary: `Renamed ${quote(topic.name)} to ${quote(name.name)}`,
      reason: op.reason,
    });
    topic.name = name.name;
  }

  const result = { topics, itemTopics, removed, applied, rejected };
  checkResult(tree, result);
  return result;
}

/**
 * The run as a whole (TDD §8 step 3): no item lost, every topic id real, at most
 * two levels, no two topics with the same name at one level. Throws `TidyError`.
 */
export function checkResult(before: Tree, result: TidyResult): void {
  const { topics, itemTopics } = result;
  for (const item of before.items) {
    const after = itemTopics.get(item.id);
    if (!after) throw new TidyError(`item ${item.id} went missing`);
    const hadTopic = item.topicIds.some((id) => before.topics.some((t) => t.id === id));
    if (hadTopic && after.length === 0) throw new TidyError(`item ${item.id} lost all its topics`);
    if (after.length > Math.max(config.maxTopicsPerItem, item.topicIds.length)) {
      throw new TidyError(`item ${item.id} has too many topics`);
    }
    if (after.some((id) => !topics.has(id))) {
      throw new TidyError(`item ${item.id} points at a removed topic`);
    }
  }
  const keys = new Set<string>();
  for (const t of topics.values()) {
    if (t.parentId !== null) {
      const parent = topics.get(t.parentId);
      if (!parent) throw new TidyError(`topic ${quote(t.name)} lost its parent`);
      if (parent.parentId !== null)
        throw new TidyError(`topic ${quote(t.name)} is three levels deep`);
    }
    const key = `${t.parentId ?? ''}|${topicKey(t.name)}`;
    if (keys.has(key)) throw new TidyError(`two topics named ${quote(t.name)} at one level`);
    keys.add(key);
  }
}

export interface TopicTotals {
  itemCount: number;
  /** Newest direct item's `createdAt`, ms; 0 when it has none. */
  lastItemAt: number;
}

/**
 * Counts every topic's direct items from scratch (TDD §8 step 3, "fix counts"; also
 * repairs counts and `lastItemAt` left behind by deletes, M6 note) and lists topics
 * to delete: no items and no remaining subtopics.
 */
export function countTopics(
  result: Pick<TidyResult, 'topics' | 'itemTopics'>,
  createdAt: Map<string, number>,
): { totals: Map<string, TopicTotals>; empty: string[] } {
  const totals = new Map<string, TopicTotals>(
    [...result.topics.keys()].map((id) => [id, { itemCount: 0, lastItemAt: 0 }]),
  );
  for (const [itemId, list] of result.itemTopics) {
    for (const id of list) {
      const t = totals.get(id);
      if (!t) continue;
      t.itemCount++;
      t.lastItemAt = Math.max(t.lastItemAt, createdAt.get(itemId) ?? 0);
    }
  }
  const empty = new Set<string>();
  const leaves = [...result.topics.values()].filter((t) => t.parentId !== null);
  for (const t of leaves) if (totals.get(t.id)!.itemCount === 0) empty.add(t.id);
  for (const t of result.topics.values()) {
    if (t.parentId !== null || totals.get(t.id)!.itemCount > 0) continue;
    const kept = leaves.some((c) => c.parentId === t.id && !empty.has(c.id));
    if (!kept) empty.add(t.id);
  }
  return { totals, empty: [...empty] };
}

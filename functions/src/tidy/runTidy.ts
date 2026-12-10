import { randomUUID } from 'node:crypto';
import { FieldValue, Timestamp, type Transaction } from 'firebase-admin/firestore';
import { topicKey } from '@mimmo/shared/text/terms';
import { db } from '../lib/admin';
import { QuotaError, type Gemini } from '../lib/gemini';
import { topicDocId } from '../processing/topics';
import {
  countTopics,
  planTidy,
  type AppliedChange,
  type IdMaker,
  type Rejected,
  type Tree,
  type TidyOp,
} from './plan';
import { buildTidyRequest, parseTidyAnswer, type PromptTopic } from './prompt';

export interface TidyDeps {
  gemini: Gemini;
  /** New topic ids; tests pass fixed ones. */
  ids?: IdMaker;
}

export interface TidyReport {
  runId: string;
  status: 'applied' | 'unchanged' | 'failed';
  applied: AppliedChange[];
  rejected: Rejected[];
  itemsMoved: number;
  topicsCreated: number;
  topicsDeleted: number;
  error?: string;
  /** The failure was Gemini's quota or overload: worth trying again soon. */
  retry?: boolean;
}

interface TopicRow {
  name: string;
  parentId: string | null;
  itemCount?: number;
  lastItemAt?: Timestamp | null;
}

interface ItemRow {
  topicIds?: string[];
  title?: string;
  createdAt?: Timestamp;
}

const topicsCol = () => db.collection('topics');
const itemsCol = () => db.collection('items');

const defaultIds: IdMaker = {
  preferred: (parentId, name) => topicDocId(parentId, name),
  random: () => topicsCol().doc().id,
};

/** Topics and items, read in the transaction when `tx` is given. */
async function readAll(tx?: Transaction) {
  const topicQ = topicsCol();
  const itemQ = itemsCol().select('topicIds', 'title', 'createdAt');
  const [topicSnap, itemSnap] = tx
    ? await Promise.all([tx.get(topicQ), tx.get(itemQ)])
    : await Promise.all([topicQ.get(), itemQ.get()]);
  const topics = new Map(topicSnap.docs.map((d) => [d.id, d.data() as TopicRow]));
  const items = new Map(itemSnap.docs.map((d) => [d.id, d.data() as ItemRow]));
  const tree: Tree = {
    topics: [...topics].map(([id, t]) => ({ id, name: t.name, parentId: t.parentId ?? null })),
    items: [...items].map(([id, i]) => ({ id, topicIds: i.topicIds ?? [] })),
  };
  return { topics, items, tree };
}

/** What the model is shown (TDD §8 step 1): direct items, newest first, titled ones listed. */
function promptTopics(all: Awaited<ReturnType<typeof readAll>>): PromptTopic[] {
  const newestFirst = [...all.items].sort(
    ([, a], [, b]) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0),
  );
  return all.tree.topics.map((t) => {
    const direct = newestFirst.filter(([, i]) => i.topicIds?.includes(t.id));
    return {
      ...t,
      itemCount: direct.length,
      items: direct.flatMap(([id, i]) => (i.title ? [{ id, title: i.title }] : [])),
    };
  });
}

const sameList = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Plans the operations again on the data read inside the transaction (a save may have
 * landed since the model call) and writes the whole run at once: new and changed
 * topics, every moved item's `topicIds` in `items` and `itemIndex`, recounted
 * `itemCount`/`lastItemAt`, empty topics deleted. Any error → nothing is written.
 */
async function apply(ops: TidyOp[], ids: IdMaker) {
  return db.runTransaction(async (tx) => {
    const all = await readAll(tx);
    const result = planTidy(all.tree, ops, ids);
    const createdAt = new Map(
      [...all.items].map(([id, i]) => [id, i.createdAt?.toMillis() ?? 0] as const),
    );
    const { totals, empty } = countTopics(result, createdAt);

    const moved = [...result.itemTopics].filter(
      ([id, list]) => !sameList(list, all.items.get(id)?.topicIds ?? []),
    );
    const indexSnaps = moved.length
      ? await tx.getAll(...moved.map(([id]) => db.collection('itemIndex').doc(id)))
      : [];

    // All reads are done; writes from here on.
    const now = FieldValue.serverTimestamp();
    let created = 0;
    let deleted = 0;
    for (const t of result.topics.values()) {
      if (empty.includes(t.id)) continue;
      const total = totals.get(t.id)!;
      const last = total.lastItemAt ? Timestamp.fromMillis(total.lastItemAt) : null;
      if (t.isNew) {
        tx.create(topicsCol().doc(t.id), {
          name: t.name,
          nameKey: topicKey(t.name),
          parentId: t.parentId,
          itemCount: total.itemCount,
          lastItemAt: last ?? now,
          createdAt: now,
          updatedAt: now,
        });
        created++;
        continue;
      }
      const old = all.topics.get(t.id)!;
      const change: Record<string, unknown> = {};
      if (old.name !== t.name) Object.assign(change, { name: t.name, nameKey: topicKey(t.name) });
      if ((old.parentId ?? null) !== t.parentId) change.parentId = t.parentId;
      if (old.itemCount !== total.itemCount) change.itemCount = total.itemCount;
      if (last && old.lastItemAt?.toMillis() !== last.toMillis()) change.lastItemAt = last;
      if (Object.keys(change).length)
        tx.update(topicsCol().doc(t.id), { ...change, updatedAt: now });
    }
    for (const id of [...result.removed, ...empty]) {
      if (!all.topics.has(id)) continue; // a new topic left empty was never created
      tx.delete(topicsCol().doc(id));
      deleted++;
    }
    for (const [i, [id, list]] of moved.entries()) {
      tx.update(itemsCol().doc(id), { topicIds: list });
      if (indexSnaps[i]?.exists) tx.update(indexSnaps[i].ref, { topicIds: list });
    }
    return { result, itemsMoved: moved.length, created, deleted };
  });
}

/**
 * The weekly tidy-up (TDD §8, FR-20): load the tree with sample titles, one Gemini
 * call for merge / split / rename operations, validate, apply in one transaction,
 * write `tidyLog/{runId}`. A failed run changes nothing (the log says why).
 */
export async function runTidy(deps: TidyDeps): Promise<TidyReport> {
  const runId = `${new Date().toISOString().slice(0, 10)}-${randomUUID().slice(0, 8)}`;
  const startedAt = Timestamp.now();
  const report: TidyReport = {
    runId,
    status: 'unchanged',
    applied: [],
    rejected: [],
    itemsMoved: 0,
    topicsCreated: 0,
    topicsDeleted: 0,
  };
  let ops: TidyOp[] = [];
  try {
    const all = await readAll();
    if (all.tree.topics.length > 0) {
      const { request, refs } = buildTidyRequest(promptTopics(all));
      ops = parseTidyAnswer(await deps.gemini.generateJson(request), refs);
    }
    const done = await apply(ops, deps.ids ?? defaultIds);
    Object.assign(report, {
      applied: done.result.applied,
      rejected: done.result.rejected,
      itemsMoved: done.itemsMoved,
      topicsCreated: done.created,
      topicsDeleted: done.deleted,
    });
    const changed = done.result.applied.length + done.itemsMoved + done.created + done.deleted > 0;
    report.status = changed ? 'applied' : 'unchanged';
  } catch (err) {
    report.status = 'failed';
    report.error = (err as Error).message?.slice(0, 500) || String(err);
    if (err instanceof QuotaError) report.retry = true;
  }
  await db
    .collection('tidyLog')
    .doc(runId)
    .set({
      ...report,
      operationsAsked: ops.length,
      startedAt,
      finishedAt: FieldValue.serverTimestamp(),
    });
  return report;
}

import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Timestamp } from 'firebase-admin/firestore';

// Admin SDK → emulators. Must be set before the functions code is imported.
const PROJECT = 'demo-mimmo';
process.env.GCLOUD_PROJECT = PROJECT;
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: PROJECT });
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';

type Admin = typeof import('../src/lib/admin');
type Fake = typeof import('../src/lib/geminiFake');
let admin: Admin;
let fakeGemini: Fake['fakeGemini'];
let runTidy: (typeof import('../src/tidy/runTidy'))['runTidy'];
let FieldValue: typeof import('firebase-admin/firestore').FieldValue;
let TimestampCls: typeof import('firebase-admin/firestore').Timestamp;

let n = 0;
const ids = {
  preferred: (p: string, name: string) => `new-${p}-${name.replace(/\W/g, '')}`,
  random: () => `rand${++n}`,
};

/**
 * Books (30 items: a split candidate) · Pastries / Pastry shops (near-duplicates) ·
 * Stuff · Travel › Vienna · Zero (stale count, no items). Every item has an index doc.
 */
async function seed() {
  const topic = (id: string, name: string, parentId: string | null, itemCount: number) =>
    admin.db.doc(`topics/${id}`).set({
      name,
      nameKey: name.toLowerCase(),
      parentId,
      itemCount,
      lastItemAt: TimestampCls.fromMillis(1),
      createdAt: TimestampCls.fromMillis(1),
      updatedAt: TimestampCls.fromMillis(1),
    });
  await Promise.all([
    topic('books', 'Books', null, 30),
    topic('pastries', 'Pastries', null, 2),
    topic('shops', 'Pastry shops', null, 1),
    topic('stuff', 'Stuff', null, 1),
    topic('travel', 'Travel', null, 0),
    topic('vienna', 'Vienna', 'travel', 1),
    topic('zero', 'Zero', null, 5), // wrong count, no items: deleted
  ]);
  const item = async (id: string, topicIds: string[], ms: number, title = `Item ${id}`) => {
    await admin.db.doc(`items/${id}`).set({
      type: 'note',
      status: 'ready',
      title,
      topicIds,
      createdAt: TimestampCls.fromMillis(ms),
      updatedAt: TimestampCls.fromMillis(ms),
    });
    await admin.db
      .doc(`itemIndex/${id}`)
      .set({ topicIds, type: 'note', searchTerms: ['x'], embedding: FieldValue.vector([1, 0, 0]) });
  };
  const writes: Promise<void>[] = [];
  for (let i = 0; i < 30; i++)
    writes.push(
      item(
        `book${String(i).padStart(2, '0')}`,
        ['books'],
        1000 + i,
        `Book ${String(i).padStart(2, '0')}`,
      ),
    );
  writes.push(
    item('cake', ['pastries'], 2000),
    item('strudel', ['pastries', 'vienna'], 3000),
    item('demel', ['shops'], 2500),
    item('misc', ['stuff'], 1500),
  );
  await Promise.all(writes);
}

const snapshot = async () => {
  const read = async (c: string) =>
    Object.fromEntries((await admin.db.collection(c).get()).docs.map((d) => [d.id, d.data()]));
  return {
    topics: await read('topics'),
    items: await read('items'),
    index: await read('itemIndex'),
  };
};

/** Model refs from the prompt text: "T3 Pastry shops" → ref by name; "i5 Book 04" → ref by title. */
function refsFor(text: string) {
  const topic = (name: string) => new RegExp(`(T\\d+) ${name} \\(`).exec(text)![1]!;
  const item = (title: string) => new RegExp(`(i\\d+) ${title}\\n`).exec(`${text}\n`)![1]!;
  return { topic, item };
}

beforeAll(async () => {
  admin = await import('../src/lib/admin');
  ({ fakeGemini } = await import('../src/lib/geminiFake'));
  ({ runTidy } = await import('../src/tidy/runTidy'));
  ({ FieldValue, Timestamp: TimestampCls } = await import('firebase-admin/firestore'));
});

beforeEach(async () => {
  await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
    { method: 'DELETE' },
  );
  await seed();
});

/** A fake whose answer is built from the prompt it receives. */
function answering(
  build: (r: ReturnType<typeof refsFor>) => Record<string, unknown>,
  before?: () => Promise<void>,
) {
  const fake = fakeGemini();
  fake.generateJson = async (req) => {
    fake.calls.push(req);
    await before?.();
    return build(refsFor((req.parts[0] as { text: string }).text));
  };
  return fake;
}

describe('tidyTopics run', () => {
  it('applies merge, split and rename; items, index and counts stay consistent', async () => {
    const gemini = answering(({ topic, item }) => ({
      merges: [{ from: topic('Pastries'), into: topic('Pastry shops'), reason: 'Same thing.' }],
      splits: [
        {
          topic: topic('Books'),
          subtopics: [
            { name: 'Novels', items: ['Book 00', 'Book 01', 'Book 02'].map(item) },
            { name: 'Science', items: ['Book 03', 'Book 04'].map(item) },
          ],
          reason: 'Big topic.',
        },
      ],
      renames: [
        { topic: topic('Stuff'), newName: 'Ricette', reason: 'bad' },
        { topic: topic('Travel'), newName: 'Trips', reason: 'Clearer.' },
      ],
    }));
    const report = await runTidy({ gemini, ids });
    expect(report.status).toBe('applied');
    expect(report.applied.map((a) => a.summary)).toEqual([
      'Merged “Pastries” into “Pastry shops”',
      'Split “Books” into “Novels” (3), “Science” (2)',
      'Renamed “Travel” to “Trips”',
    ]);
    expect(report.rejected).toEqual([
      { op: 'rename', summary: 'Rename “Stuff” to “Ricette”', why: 'name is not in English' },
    ]);

    const after = await snapshot();
    // merge: Pastries gone, its items moved (no duplicates), in items AND itemIndex
    expect(after.topics.pastries).toBeUndefined();
    expect(after.items.cake!.topicIds).toEqual(['shops']);
    expect(after.items.strudel!.topicIds).toEqual(['shops', 'vienna']);
    expect(after.index.strudel!.topicIds).toEqual(['shops', 'vienna']);
    // split
    const novels = 'new-books-Novels';
    expect(after.topics[novels]).toMatchObject({
      name: 'Novels',
      nameKey: 'novel',
      parentId: 'books',
      itemCount: 3,
    });
    expect(after.items.book01!.topicIds).toEqual([novels]);
    expect(after.index.book04!.topicIds).toEqual(['new-books-Science']);
    expect(after.items.book10!.topicIds).toEqual(['books']);
    // rename keeps the id
    expect(after.topics.travel).toMatchObject({ name: 'Trips', nameKey: 'trip' });
    // empty topic deleted; other fields of items untouched
    expect(after.topics.zero).toBeUndefined();
    expect(after.items.cake!.title).toBe('Item cake');

    // counts match the items, lastItemAt = newest direct item
    for (const [id, t] of Object.entries(after.topics)) {
      const direct = Object.values(after.items).filter((i) =>
        (i.topicIds as string[]).includes(id),
      );
      expect(t.itemCount, id).toBe(direct.length);
    }
    expect((after.topics.shops!.lastItemAt as Timestamp).toMillis()).toBe(3000);
    expect((after.topics.books!.lastItemAt as Timestamp).toMillis()).toBe(1029);
    // every item still has a topic that exists
    for (const i of Object.values(after.items)) {
      expect((i.topicIds as string[]).every((t) => after.topics[t])).toBe(true);
    }

    const log = (await admin.db.collection('tidyLog').get()).docs.map((d) => d.data());
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({
      status: 'applied',
      itemsMoved: 7,
      topicsCreated: 2,
      topicsDeleted: 2,
      operationsAsked: 4,
    });

    // the prompt: big leaf topic shows all titles, others 5
    const text = (gemini.calls[0]!.parts[0] as { text: string }).text;
    expect(text).toContain('Books (30 items, all titles)');
    expect(text).toContain('Zero (0 items)');
  });

  it('a failed Gemini call changes nothing and is logged', async () => {
    const before = await snapshot();
    const report = await runTidy({ gemini: fakeGemini(['error']), ids });
    expect(report.status).toBe('failed');
    expect(await snapshot()).toEqual(before);
    const log = (await admin.db.collection('tidyLog').get()).docs.map((d) => d.data());
    expect(log[0]).toMatchObject({ status: 'failed', error: 'Gemini 500: fake failure' });
  });

  it('a quota answer changes nothing and asks for a retry', async () => {
    const before = await snapshot();
    const report = await runTidy({ gemini: fakeGemini(['quota']), ids });
    expect(report).toMatchObject({ status: 'failed', retry: true });
    expect(await snapshot()).toEqual(before);
  });

  it('a run that would break the tree changes nothing', async () => {
    const before = await snapshot();
    // The id maker only hands out an id that exists already: the split can't create its
    // subtopic, so the whole run (the merge included) must be dropped.
    const bad = { preferred: () => 'vienna', random: () => 'vienna' };
    const gemini = answering(({ topic, item }) => ({
      merges: [{ from: topic('Pastries'), into: topic('Pastry shops'), reason: 'x' }],
      splits: [
        {
          topic: topic('Books'),
          subtopics: [
            { name: 'Novels', items: [item('Book 00'), item('Book 01')] },
            { name: 'Poems', items: [item('Book 02'), item('Book 03')] },
          ],
          reason: 'x',
        },
      ],
      renames: [],
    }));
    const report = await runTidy({ gemini, ids: bad });
    expect(report.status).toBe('failed');
    expect(await snapshot()).toEqual(before);
  });

  it('re-checks against fresh data: a topic deleted after the model call is skipped', async () => {
    const gemini = answering(
      ({ topic }) => ({
        merges: [{ from: topic('Stuff'), into: topic('Pastry shops'), reason: 'x' }],
        splits: [],
        renames: [{ topic: topic('Pastries'), newName: 'Cakes', reason: 'x' }],
      }),
      async () => {
        await admin.db.doc('items/misc').delete();
        await admin.db.doc('topics/stuff').delete();
      },
    );
    const report = await runTidy({ gemini, ids });
    expect(report.rejected.map((r) => r.why)).toEqual(['topic not found']);
    expect(report.applied.map((a) => a.summary)).toEqual(['Renamed “Pastries” to “Cakes”']);
  });

  it('moves more than 500 items in one run (one transaction, > 1,000 writes)', async () => {
    const writer = admin.db.bulkWriter();
    await admin.db.doc('topics/notes').set({ name: 'Notes', parentId: null, itemCount: 600 });
    for (let i = 0; i < 600; i++) {
      const topicIds = ['notes'];
      void writer.set(admin.db.doc(`items/n${i}`), {
        title: `Note ${i}`,
        topicIds,
        createdAt: TimestampCls.fromMillis(i),
      });
      void writer.set(admin.db.doc(`itemIndex/n${i}`), { topicIds });
    }
    await writer.close();
    const gemini = answering(({ topic }) => ({
      merges: [{ from: topic('Notes'), into: topic('Stuff'), reason: 'x' }],
      splits: [],
      renames: [],
    }));
    const report = await runTidy({ gemini, ids });
    expect(report.status).toBe('applied');
    expect(report.itemsMoved).toBe(600);
    expect((await admin.db.doc('itemIndex/n599').get()).data()!.topicIds).toEqual(['stuff']);
    expect((await admin.db.doc('topics/stuff').get()).data()!.itemCount).toBe(601);
  }, 60_000);

  it('with no topics, skips Gemini', async () => {
    await fetch(
      `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
      { method: 'DELETE' },
    );
    const gemini = fakeGemini();
    const report = await runTidy({ gemini, ids });
    expect(report.status).toBe('unchanged');
    expect(gemini.calls).toHaveLength(0);
  });
});

import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

// Admin SDK → emulators. Must be set before the functions code is imported.
const PROJECT = 'demo-mimmo';
const BUCKET = `${PROJECT}.appspot.com`;
const OWNER = 'processing-owner-uid';
process.env.GCLOUD_PROJECT = PROJECT;
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: PROJECT, storageBucket: BUCKET });
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= '127.0.0.1:9199';
process.env.OWNER_UID = OWNER;

type Admin = typeof import('../src/lib/admin');
type Proc = typeof import('../src/processing/processItem');
type Fake = typeof import('../src/lib/geminiFake');
let admin: Admin;
let processItem: Proc['processItem'];
/** Runs the item's current run, as its task would. */
const run = async (id: string, attempt: number, deps: Parameters<Proc['processItem']>[3]) =>
  processItem(
    id,
    ((await admin.db.doc(`items/${id}`).get()).data()?.proc?.runId as string) ?? 'none',
    attempt,
    deps,
  );
let fakeGemini: Fake['fakeGemini'];
let handleCapture: (typeof import('../src/capture/capture'))['handleCapture'];
let retryDue: (typeof import('../src/processing/retryQueued'))['retryDue'];
let handleRetryItem: (typeof import('../src/processing/retryItem'))['handleRetryItem'];
const enqueued: string[] = [];

const owner = { uid: OWNER, token: {} } as never;
const save = async (text: string) => {
  const res = await handleCapture({ auth: owner, data: { text } }, { resolve: async (u) => u });
  return res.itemId!;
};
const card = async (id: string) => (await admin.db.doc(`items/${id}`).get()).data()!;
const content = async (id: string) => (await admin.db.doc(`items/${id}/content/main`).get()).data();
const index = async (id: string) => (await admin.db.doc(`itemIndex/${id}`).get()).data();
const topics = async () =>
  (await admin.db.collection('topics').get()).docs.map(
    (d) => ({ id: d.id, ...d.data() }) as Record<string, unknown>,
  );

const answer = (over: Record<string, unknown> = {}) => ({
  title: 'Torta Sacher da Demel',
  summary: 'Una nota sulla torta Sacher del Café Demel a Vienna.',
  language: 'it',
  entities: [{ kind: 'place', name: 'Café Demel', details: 'Vienna' }],
  searchTerms: ['Sachertorte', 'pasticceria', 'pastry shop'],
  topics: [{ topic: 'Pastry shops', subtopic: 'Vienna' }],
  ...over,
});
const readPage = async (url: string) => ({
  finalUrl: url,
  title: 'Best cafés in Vienna',
  text: 'Café Central and Café Sperl serve the best Melange in town.',
});

beforeAll(async () => {
  admin = await import('../src/lib/admin');
  ({ processItem } = await import('../src/processing/processItem'));
  ({ fakeGemini } = await import('../src/lib/geminiFake'));
  ({ handleCapture } = await import('../src/capture/capture'));
  ({ retryDue } = await import('../src/processing/retryQueued'));
  ({ handleRetryItem } = await import('../src/processing/retryItem'));
  (await import('../src/processing/enqueue')).setEnqueueForTests(async (id) => {
    enqueued.push(id);
  });
});

beforeEach(async () => {
  enqueued.length = 0;
  await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
    { method: 'DELETE' },
  );
});

describe('processItem: new → ready', () => {
  it('writes the card, the index and the topics', async () => {
    const id = await save('Torta Sacher buonissima da Demel, Vienna.');
    expect(enqueued).toEqual([id]);
    const gemini = fakeGemini([answer()]);
    expect(await run(id, 1, { gemini })).toBe('ready');

    expect(gemini.calls[0]!.parts[0]).toMatchObject({
      text: expect.stringContaining('Torta Sacher buonissima'),
    });
    const c = await card(id);
    expect(c).toMatchObject({
      status: 'ready',
      title: 'Torta Sacher da Demel',
      language: 'it',
      entities: [{ kind: 'place', name: 'Café Demel', details: 'Vienna' }],
      proc: { attempts: 1, lastError: null, reason: 'new' },
    });
    const all = await topics();
    const parent = all.find((t) => t.name === 'Pastry shops')!;
    const child = all.find((t) => t.name === 'Vienna')!;
    expect(parent).toMatchObject({ nameKey: 'pastry shop', parentId: null, itemCount: 0 });
    expect(child).toMatchObject({ nameKey: 'vienna', parentId: parent.id, itemCount: 1 });
    expect(c.topicIds).toEqual([child.id]);

    const idx = (await index(id))!;
    expect(idx.embedding.toArray()).toHaveLength(768);
    expect(idx.searchTerms).toEqual(['sachertorte', 'pasticceria', 'pastry shop', 'cafe demel']);
    expect(idx).toMatchObject({ topicIds: [child.id], type: 'note' });
    expect(gemini.embedCalls[0]).toMatch(/^title: Torta Sacher da Demel \| text: /);
    expect(await content(id)).toEqual({ noteText: 'Torta Sacher buonissima da Demel, Vienna.' });
  });

  it('reuses topics by key and moves counts when an item changes topic', async () => {
    const a = await save('first');
    await run(a, 1, {
      gemini: fakeGemini([answer({ topics: [{ topic: 'Pastry shops', subtopic: null }] })]),
    });
    const b = await save('second');
    await run(b, 1, {
      gemini: fakeGemini([answer({ topics: [{ topic: 'pastry shop', subtopic: null }] })]),
    });
    let all = await topics();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ name: 'Pastry shops', itemCount: 2 });

    // b is edited and re-processed into another topic: Pastry shops goes down to 1.
    await admin.db.doc(`items/${b}`).update({ status: 'processing', 'proc.reason': 'edit' });
    await run(b, 1, {
      gemini: fakeGemini([answer({ topics: [{ topic: 'Philosophy', subtopic: null }] })]),
    });
    all = await topics();
    expect(all.find((t) => t.name === 'Pastry shops')).toMatchObject({ itemCount: 1 });
    expect(all.find((t) => t.name === 'Philosophy')).toMatchObject({ itemCount: 1 });
  });

  it('never overwrites a title the owner typed', async () => {
    const id = await save('note');
    await admin.db.doc(`items/${id}`).update({ title: 'My title', titleSetByOwner: true });
    await run(id, 1, { gemini: fakeGemini([answer()]) });
    expect(await card(id)).toMatchObject({
      status: 'ready',
      title: 'My title',
      summary: expect.any(String),
    });
  });

  it('a reel keeps the owner text as its extracted text', async () => {
    const text = 'https://www.instagram.com/reel/Abc123/ Die beste Konditorei in Wien: Demel.';
    const id = await save(text);
    expect(
      await run(id, 1, {
        gemini: fakeGemini([answer({ language: 'de', title: 'Best pastry shop in Vienna' })]),
      }),
    ).toBe('ready');
    const ct = (await content(id))!;
    expect(ct.extractedText).toBe(ct.ownerText);
    expect(ct.ownerText).toContain('Die beste Konditorei');
    expect(await card(id)).toMatchObject({
      type: 'instagram_reel',
      language: 'de',
      title: 'Best pastry shop in Vienna',
    });
  });

  it('a link stores the article text', async () => {
    const id = await save('https://mag.example/vienna-cafes');
    const gemini = fakeGemini([answer({ language: 'en', title: 'Best cafés in Vienna' })]);
    expect(await run(id, 1, { gemini, readPage })).toBe('ready');
    expect((await content(id))!.extractedText).toContain('Café Sperl');
    expect((gemini.calls[0]!.parts[0] as { text: string }).text).toContain(
      'Page title:\nBest cafés in Vienna',
    );
  });

  it('skips items that are not processing', async () => {
    const id = await save('https://www.instagram.com/reel/NoText1/');
    expect(await run(id, 1, { gemini: fakeGemini() })).toBe('skipped'); // needs_content
    expect(await run('missing', 1, { gemini: fakeGemini() })).toBe('skipped');
  });

  it('drops its result when the item changed meanwhile', async () => {
    const id = await save('original');
    const gemini = fakeGemini([answer()]);
    const slow = {
      ...gemini,
      generateJson: async (r: Parameters<typeof gemini.generateJson>[0]) => {
        await admin.db
          .doc(`items/${id}`)
          .update({ 'proc.runId': 'a-newer-run', 'proc.reason': 'content_added' });
        return gemini.generateJson(r);
      },
    };
    expect(await run(id, 1, { gemini: slow })).toBe('stale');
    expect(await card(id)).toMatchObject({ status: 'processing' });
    expect(await index(id)).toBeUndefined();
  });
  it("skips an older run's task once text was added (new run)", async () => {
    const id = await save('first words');
    const oldRun = (await card(id)).proc.runId as string;
    await handleCapture({ auth: owner, data: { itemId: id, text: 'more words' } });
    expect((await card(id)).proc.runId).not.toBe(oldRun);
    expect(await processItem(id, oldRun, 2, { gemini: fakeGemini(['error']) })).toBe('skipped');
    expect(await run(id, 1, { gemini: fakeGemini([answer()]) })).toBe('ready');
  });
});

describe('quota → queued → retried → ready', () => {
  it('waits without using an attempt, then retryQueued brings it back', async () => {
    const id = await save('quota note');
    const now = new Date();
    expect(await run(id, 1, { gemini: fakeGemini(['quota']), now: () => now })).toBe('queued');
    const q = await card(id);
    expect(q).toMatchObject({ status: 'queued', proc: { attempts: 0 } });
    expect(q.proc.nextAttemptAt.toMillis()).toBe(now.getTime() + 25 * 60 * 1000);

    enqueued.length = 0;
    expect((await retryDue(new Date(now.getTime() + 10 * 60 * 1000))).queued).toBe(0);
    expect((await retryDue(new Date(now.getTime() + 26 * 60 * 1000))).queued).toBe(1);
    expect(enqueued).toEqual([id]);
    expect(await card(id)).toMatchObject({ status: 'processing', proc: { nextAttemptAt: null } });
    expect(await run(id, 1, { gemini: fakeGemini([answer()]) })).toBe('ready');
  });

  it('a quota error on the embedding call also queues', async () => {
    const id = await save('embed quota');
    expect(await run(id, 1, { gemini: fakeGemini([answer()], ['quota']) })).toBe('queued');
  });
});

describe('3 errors → failed → Retry → ready', () => {
  it('re-throws twice, fails on the 3rd attempt, and Retry starts over', async () => {
    const id = await save('error note');
    const gemini = fakeGemini(['error', 'error', 'error']);
    await expect(run(id, 1, { gemini })).rejects.toThrow();
    expect(await card(id)).toMatchObject({ status: 'processing', proc: { attempts: 1 } });
    await expect(run(id, 2, { gemini })).rejects.toThrow();
    expect(await run(id, 3, { gemini })).toBe('failed');
    expect(await card(id)).toMatchObject({
      status: 'failed',
      proc: { attempts: 3, lastError: 'The AI couldn’t process this item' },
    });

    enqueued.length = 0;
    expect(await handleRetryItem({ auth: owner, data: { itemId: id } })).toEqual({ status: 'ok' });
    expect(enqueued).toEqual([id]);
    expect(await card(id)).toMatchObject({
      status: 'processing',
      proc: { attempts: 0, lastError: null, reason: 'retry' },
    });
    expect(await run(id, 1, { gemini: fakeGemini([answer()]) })).toBe('ready');
  });

  it('an unreadable link fails with a plain reason', async () => {
    const id = await save('https://gone.example/page');
    const { PageError } = await import('../src/processing/inputs/readPage');
    const broken = async () => {
      throw new PageError('The page answered 404');
    };
    expect(await run(id, 3, { gemini: fakeGemini(), readPage: broken })).toBe('failed');
    expect(await card(id)).toMatchObject({ proc: { lastError: 'The page answered 404' } });
  });

  it('retryItem is owner-only', async () => {
    await expect(
      handleRetryItem({ auth: { uid: 'stranger', token: {} } as never, data: { itemId: 'x' } }),
    ).rejects.toThrow('private');
    await expect(handleRetryItem({ auth: owner, data: {} })).rejects.toThrow();
  });
});

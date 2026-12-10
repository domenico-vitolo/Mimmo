import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bookCover } from './fixtures';

// Admin SDK → emulators. Must be set before the functions code is imported.
const PROJECT = 'demo-mimmo';
const BUCKET = `${PROJECT}.appspot.com`;
const OWNER = 'items-owner-uid';
process.env.GCLOUD_PROJECT = PROJECT;
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: PROJECT, storageBucket: BUCKET });
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= '127.0.0.1:9199';
process.env.OWNER_UID = OWNER;

type Admin = typeof import('../src/lib/admin');
type Proc = typeof import('../src/processing/processItem');
let admin: Admin;
let processItem: Proc['processItem'];
let fakeGemini: (typeof import('../src/lib/geminiFake'))['fakeGemini'];
let handleCapture: (typeof import('../src/capture/capture'))['handleCapture'];
let handleUpdateItem: (typeof import('../src/items/updateItem'))['handleUpdateItem'];
let handleDeleteItem: (typeof import('../src/items/deleteItem'))['handleDeleteItem'];
const enqueued: string[] = [];

const owner = { uid: OWNER, token: {} } as never;
const stranger = { uid: 'someone-else', token: {} } as never;
const card = async (id: string) => (await admin.db.doc(`items/${id}`).get()).data()!;
const content = async (id: string) => (await admin.db.doc(`items/${id}/content/main`).get()).data();
const topic = async (id: string) => (await admin.db.doc(`topics/${id}`).get()).data();
const exists = async (path: string) => (await admin.bucket().file(path).exists())[0];
type Deps = Parameters<Proc['processItem']>[3];
const run = async (id: string, deps: Deps) =>
  processItem(id, (await card(id)).proc.runId as string, 1, deps);
const update = (data: Record<string, unknown>) => handleUpdateItem({ auth: owner, data });

async function save(text: string, uploadPaths: string[] = []): Promise<string> {
  const res = await handleCapture(
    { auth: owner, data: { text, uploadPaths } },
    { resolve: async (u) => u },
  );
  expect(res.status).toBe('saved');
  return res.itemId!;
}
async function upload(name: string, body: Buffer, contentType: string): Promise<string> {
  const path = `uploads/${OWNER}/${crypto.randomUUID()}/${name}`;
  await admin.bucket().file(path).save(body, { contentType });
  return path;
}

const answer = (over: Record<string, unknown> = {}) => ({
  title: 'Torta Sacher da Demel',
  summary: 'Una nota sulla torta Sacher del Café Demel a Vienna.',
  language: 'it',
  entities: [{ kind: 'place', name: 'Café Demel', details: 'Vienna' }],
  searchTerms: ['Sachertorte', 'pastry shop'],
  topics: [{ topic: 'Pastry shops', subtopic: 'Vienna' }],
  ...over,
});
const failingPage = async () => {
  throw new Error('the page must not be read again');
};

beforeAll(async () => {
  admin = await import('../src/lib/admin');
  ({ processItem } = await import('../src/processing/processItem'));
  ({ fakeGemini } = await import('../src/lib/geminiFake'));
  ({ handleCapture } = await import('../src/capture/capture'));
  ({ handleUpdateItem } = await import('../src/items/updateItem'));
  ({ handleDeleteItem } = await import('../src/items/deleteItem'));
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
  const [files] = await admin.bucket().getFiles();
  await Promise.all(files.map((f) => f.delete({ ignoreNotFound: true })));
});

describe('updateItem (TDD §7.6)', () => {
  it('a title edit sticks and does not re-process', async () => {
    const id = await save('Sacher da Demel, la migliore');
    await run(id, { gemini: fakeGemini([answer()]) });
    const runId = (await card(id)).proc.runId;
    enqueued.length = 0;

    expect(await update({ itemId: id, title: '  My Sacher  ' })).toEqual({
      status: 'ok',
      reprocessing: false,
    });
    const c = await card(id);
    expect(c.title).toBe('My Sacher');
    expect(c.titleSetByOwner).toBe(true);
    expect(c.status).toBe('ready');
    expect(c.proc.runId).toBe(runId);
    expect(enqueued).toEqual([]);

    // A later content edit re-processes but the AI never overwrites the owner's title (D11).
    await update({ itemId: id, noteText: 'Sacher da Demel e Sacher Hotel' });
    expect(await run(id, { gemini: fakeGemini([answer({ title: 'AI title' })]) })).toBe('ready');
    expect((await card(id)).title).toBe('My Sacher');
  });

  it('a note edit re-processes: old topics kept meanwhile, then moved', async () => {
    const id = await save('Sacher da Demel');
    await run(id, { gemini: fakeGemini([answer()]) });
    const before = await card(id);
    const oldTopic = before.topicIds[0] as string;
    expect((await topic(oldTopic))?.itemCount).toBe(1);
    enqueued.length = 0;

    expect(await update({ itemId: id, noteText: 'Cornetti a Napoli' })).toEqual({
      status: 'ok',
      reprocessing: true,
    });
    const mid = await card(id);
    expect(mid.status).toBe('processing');
    expect(mid.proc.reason).toBe('edit');
    expect(mid.proc.runId).not.toBe(before.proc.runId);
    expect(mid.topicIds).toEqual(before.topicIds); // stays in its Library sections (§7.5)
    expect(mid.preview).toBe('Cornetti a Napoli');
    expect(enqueued).toEqual([id]);
    expect((await content(id))?.noteText).toBe('Cornetti a Napoli');

    // The run started before the edit is out of date.
    expect(await processItem(id, before.proc.runId, 1, { gemini: fakeGemini([answer()]) })).toBe(
      'skipped',
    );

    const gemini = fakeGemini([answer({ topics: [{ topic: 'Bakeries', subtopic: 'Naples' }] })]);
    expect(await run(id, { gemini })).toBe('ready');
    const after = await card(id);
    expect(after.topicIds).not.toContain(oldTopic);
    expect((await topic(oldTopic))?.itemCount).toBe(0);
    expect((await topic(after.topicIds[0] as string))?.itemCount).toBe(1);
  });

  it('the same text again changes nothing; an empty note is refused', async () => {
    const id = await save('Sacher da Demel');
    enqueued.length = 0;
    expect(await update({ itemId: id, noteText: 'Sacher da Demel' })).toMatchObject({
      reprocessing: false,
    });
    expect(enqueued).toEqual([]);
    expect(await update({ itemId: id, noteText: '   ' })).toMatchObject({ status: 'error' });
    expect(await update({ itemId: id, title: '' })).toMatchObject({ status: 'error' });
  });

  it('reel: the edited text is both the owner text and the extracted text (FR-13)', async () => {
    const id = await save('https://www.instagram.com/reel/abc123/');
    expect((await card(id)).status).toBe('needs_content');
    await update({ itemId: id, ownerText: 'Demel in Vienna sells Sachertorte' });
    expect(await content(id)).toMatchObject({
      ownerText: 'Demel in Vienna sells Sachertorte',
      extractedText: 'Demel in Vienna sells Sachertorte',
    });
    expect((await card(id)).status).toBe('processing');
    expect(enqueued).toContain(id);
  });

  it('corrected extracted text is used as is when the item re-processes', async () => {
    const id = await save('https://mag.example/cafes');
    const readPage = async (url: string) => ({
      finalUrl: url,
      title: 'Cafés',
      text: 'Café Central and Café Sperl serve the best Melange in town.',
    });
    await run(id, { gemini: fakeGemini([answer()]), readPage });
    await update({ itemId: id, extractedText: 'Café Central only.' });
    expect((await content(id))?.extractedTextSetByOwner).toBe(true);

    const gemini = fakeGemini([answer()]);
    expect(await run(id, { gemini, readPage: failingPage })).toBe('ready');
    expect((await content(id))?.extractedText).toBe('Café Central only.');
    expect(JSON.stringify(gemini.calls[0])).toContain('Café Central only.');
  });

  it('only the owner may edit', async () => {
    const id = await save('Sacher');
    await expect(
      handleUpdateItem({ auth: stranger, data: { itemId: id, title: 'x' } }),
    ).rejects.toThrow();
  });
});

describe('deleteItem (TDD §7.6, D14)', () => {
  it('removes files, content, index, dedupe docs and fixes topic counts', async () => {
    const id = await save('', [await upload('cover.jpg', await bookCover(), 'image/jpeg')]);
    await run(id, {
      gemini: fakeGemini([
        answer({ topics: [{ topic: 'Books', subtopic: 'Psychology' }], extractedText: 'COVER' }),
      ]),
    });
    const c = await card(id);
    expect(c.status).toBe('ready');
    const paths = [c.files[0].path as string, c.thumb as string];
    for (const p of paths) expect(await exists(p)).toBe(true);
    // An older `file:` key left behind by added files (M3 note) goes too.
    await admin.db.collection('dedupe').doc('stale-key').set({ itemId: id, key: 'file:old' });
    const topicId = c.topicIds[0] as string;
    expect((await topic(topicId))?.itemCount).toBe(1);

    expect(await handleDeleteItem({ auth: owner, data: { itemId: id } })).toEqual({ status: 'ok' });
    for (const p of paths) expect(await exists(p)).toBe(false);
    expect((await admin.db.doc(`items/${id}`).get()).exists).toBe(false);
    expect(await content(id)).toBeUndefined();
    expect((await admin.db.doc(`itemIndex/${id}`).get()).exists).toBe(false);
    expect((await admin.db.collection('dedupe').where('itemId', '==', id).get()).size).toBe(0);
    expect((await topic(topicId))?.itemCount).toBe(0);

    // Deleting again is harmless.
    expect(await handleDeleteItem({ auth: owner, data: { itemId: id } })).toEqual({ status: 'ok' });
  });

  it('a run still going when the item is deleted writes nothing', async () => {
    const id = await save('Sacher da Demel');
    const runId = (await card(id)).proc.runId as string;
    await handleDeleteItem({ auth: owner, data: { itemId: id } });
    expect(await processItem(id, runId, 1, { gemini: fakeGemini([answer()]) })).toBe('skipped');
    expect((await admin.db.doc(`items/${id}`).get()).exists).toBe(false);
    expect((await admin.db.collection('topics').get()).size).toBe(0);
  });

  it('a run already going when the delete starts writes nothing back', async () => {
    const id = await save('Sacher da Demel');
    const runId = (await card(id)).proc.runId as string;
    // Simulate the delete's first step, then the run finishing before the card is gone.
    await admin.db.doc(`items/${id}`).update({ 'proc.runId': 'deleted' });
    expect(await processItem(id, runId, 1, { gemini: fakeGemini([answer()]) })).toBe('skipped');
    expect((await admin.db.doc(`itemIndex/${id}`).get()).exists).toBe(false);
    await handleDeleteItem({ auth: owner, data: { itemId: id } });
    expect((await admin.db.doc(`items/${id}`).get()).exists).toBe(false);
  });

  it('only the owner may delete', async () => {
    const id = await save('Sacher');
    await expect(handleDeleteItem({ auth: stranger, data: { itemId: id } })).rejects.toThrow();
    expect((await admin.db.doc(`items/${id}`).get()).exists).toBe(true);
  });
});

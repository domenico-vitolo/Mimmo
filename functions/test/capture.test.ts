import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

// Admin SDK → emulators. Must be set before the functions code is imported.
const PROJECT = 'demo-mimmo';
const BUCKET = `${PROJECT}.appspot.com`;
const OWNER = 'capture-owner-uid';
process.env.GCLOUD_PROJECT = PROJECT;
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: PROJECT, storageBucket: BUCKET });
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= '127.0.0.1:9199';
process.env.OWNER_UID = OWNER;

type Mod = typeof import('../src/capture/capture');
type Admin = typeof import('../src/lib/admin');
let handleCapture: Mod['handleCapture'];
let admin: Admin;
const enqueued: string[] = [];

const owner = { uid: OWNER, token: {} } as never;
const call = (data: unknown, auth: unknown = owner) =>
  handleCapture({ auth: auth as never, data }, { resolve: async (u) => u });

async function upload(name: string, body: Buffer | string, contentType: string): Promise<string> {
  const path = `uploads/${OWNER}/${crypto.randomUUID()}/${name}`;
  await admin
    .bucket()
    .file(path)
    .save(typeof body === 'string' ? Buffer.from(body) : body, { contentType });
  return path;
}

const items = async () => (await admin.db.collection('items').get()).docs;
const content = async (id: string) => (await admin.db.doc(`items/${id}/content/main`).get()).data();

beforeAll(async () => {
  ({ handleCapture } = await import('../src/capture/capture'));
  admin = await import('../src/lib/admin');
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
  await Promise.all(files.map((f) => f.delete()));
});

describe('capture: notes', () => {
  it('creates the card and the verbatim content, waiting for the AI', async () => {
    const text = 'Thoughts about god.\n  Kept exactly as written.  ';
    const res = await call({ text });
    expect(res).toMatchObject({ status: 'saved', message: 'Saved to Mimmo' });

    const card = (await admin.db.doc(`items/${res.itemId}`).get()).data()!;
    expect(card).toMatchObject({
      type: 'note',
      status: 'processing',
      titleSetByOwner: false,
      topicIds: [],
      files: [],
      preview: 'Thoughts about god.\n  Kept exactly as written.',
      proc: { attempts: 0, reason: 'new' },
    });
    expect(card.createdAt).toBeDefined();
    expect(await content(res.itemId!)).toEqual({ noteText: text });
    expect(enqueued).toEqual([res.itemId]);
  });

  it('never de-duplicates notes', async () => {
    await call({ text: 'same' });
    await call({ text: 'same' });
    expect(await items()).toHaveLength(2);
  });

  it('refuses an empty save', async () => {
    expect(await call({ text: '  ' })).toEqual({
      status: 'error',
      message: 'Write something or attach a file',
    });
    expect(await items()).toHaveLength(0);
  });
});

describe('capture: links', () => {
  const REEL = 'https://www.instagram.com/reel/C9xYz12AbCd/?igsh=abc';

  it('reel link with text → instagram_reel with the text as content', async () => {
    const res = await call({ text: `${REEL}\nPastry shops in Vienna` });
    const card = (await admin.db.doc(`items/${res.itemId}`).get()).data()!;
    expect(card).toMatchObject({
      type: 'instagram_reel',
      status: 'processing',
      sourceUrl: REEL,
      normalizedUrl: 'https://instagram.com/reel/C9xYz12AbCd',
    });
    expect(await content(res.itemId!)).toEqual({
      ownerText: 'Pastry shops in Vienna',
      extractedText: 'Pastry shops in Vienna',
    });
  });

  it('reel link without text → needs_content', async () => {
    const res = await call({ text: REEL });
    const card = (await admin.db.doc(`items/${res.itemId}`).get()).data()!;
    expect(card).toMatchObject({ type: 'instagram_reel', status: 'needs_content' });
    expect(enqueued).toEqual([]);
  });

  it('the same link again → duplicate with the first item and date', async () => {
    const first = await call({ text: REEL });
    const again = await call({ text: 'https://instagram.com/reels/C9xYz12AbCd with other words' });
    expect(again).toMatchObject({
      status: 'duplicate',
      itemId: first.itemId,
      message: expect.stringMatching(/^Already saved on \d{1,2} [A-Z][a-z]{2}$/),
    });
    expect(again.savedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(await items()).toHaveLength(1);
  });

  it('resolves TikTok short links before the duplicate check', async () => {
    const resolve = async () => 'https://tiktok.com/@chef/video/42';
    const a = await handleCapture(
      { auth: owner, data: { text: 'https://vm.tiktok.com/ZMx/ yum' } },
      { resolve },
    );
    const b = await call({ text: 'https://www.tiktok.com/@chef/video/42?_t=1' });
    expect(a.status).toBe('saved');
    expect(b).toMatchObject({ status: 'duplicate', itemId: a.itemId });
  });
});

describe('capture: files', () => {
  it('claims a PDF upload into the item and removes the upload', async () => {
    const path = await upload('paper.pdf', '%PDF-1.4 zero-sum', 'application/pdf');
    const res = await call({ text: 'zero-sum paper', uploadPaths: [path] });
    expect(res.status).toBe('saved');

    const card = (await admin.db.doc(`items/${res.itemId}`).get()).data()!;
    expect(card.type).toBe('pdf');
    expect(card.files).toHaveLength(1);
    expect(card.files[0]).toMatchObject({
      kind: 'pdf',
      mime: 'application/pdf',
      name: 'paper.pdf',
      size: 17,
    });
    expect(card.files[0].path).toMatch(new RegExp(`^items/${res.itemId}/[0-9a-f]{16}\\.pdf$`));
    expect((await admin.bucket().file(card.files[0].path).exists())[0]).toBe(true);
    expect((await admin.bucket().file(path).exists())[0]).toBe(false);
  });

  it('the same file again → duplicate, nothing extra kept', async () => {
    const first = await call({ uploadPaths: [await upload('a.jpg', 'same bytes', 'image/jpeg')] });
    const again = await call({ uploadPaths: [await upload('b.jpg', 'same bytes', 'image/jpeg')] });
    expect(again).toMatchObject({ status: 'duplicate', itemId: first.itemId });
    expect(await items()).toHaveLength(1);
    const [left] = await admin.bucket().getFiles();
    expect(left.map((f) => f.name)).toHaveLength(1);
  });

  it('several photos become one image item', async () => {
    const paths = [
      await upload('1.png', 'one', 'image/png'),
      await upload('2.png', 'two', 'image/png'),
    ];
    const res = await call({ uploadPaths: paths });
    const card = (await admin.db.doc(`items/${res.itemId}`).get()).data()!;
    expect(card).toMatchObject({ type: 'image', status: 'processing' });
    expect(card.files).toHaveLength(2);
  });

  it('rejects a file over 25 MB', async () => {
    const path = await upload('big.pdf', Buffer.alloc(25 * 1024 * 1024 + 1), 'application/pdf');
    expect(await call({ uploadPaths: [path] })).toEqual({
      status: 'error',
      message: 'File too large (max 25 MB)',
    });
    expect(await items()).toHaveLength(0);
  });

  it('rejects other file types', async () => {
    const path = await upload('clip.mov', 'video', 'video/quicktime');
    expect(await call({ uploadPaths: [path] })).toMatchObject({ status: 'error' });
  });

  it("refuses paths outside the owner's uploads folder", async () => {
    for (const p of [
      'items/x/1.pdf',
      'uploads/someone/abc/a.pdf',
      `uploads/${OWNER}/abc/../x/a.pdf`,
    ]) {
      expect(await call({ uploadPaths: [p] })).toMatchObject({ status: 'error' });
    }
  });
});

describe('capture: who may call it', () => {
  it('rejects anonymous callers and other accounts', async () => {
    await expect(call({ text: 'hi' }, null)).rejects.toMatchObject({ code: 'unauthenticated' });
    await expect(call({ text: 'hi' }, { uid: 'stranger', token: {} })).rejects.toMatchObject({
      code: 'permission-denied',
    });
    expect(await items()).toHaveLength(0);
  });
});

describe('capture: adding content (§6.7)', () => {
  it('adds a photo and text to a needs_content reel', async () => {
    const reel = await call({ text: 'https://www.instagram.com/reel/AddMore1/' });
    const path = await upload('shot.png', 'screenshot', 'image/png');
    const res = await call({ itemId: reel.itemId, text: 'Recipe: carbonara', uploadPaths: [path] });
    expect(res).toMatchObject({ status: 'saved', itemId: reel.itemId });

    const card = (await admin.db.doc(`items/${reel.itemId}`).get()).data()!;
    expect(card).toMatchObject({ status: 'processing', proc: { reason: 'content_added' } });
    expect(card.files).toHaveLength(1);
    expect(await content(reel.itemId!)).toMatchObject({ ownerText: 'Recipe: carbonara' });
    expect((await admin.bucket().file(path).exists())[0]).toBe(false);
    expect(enqueued).toEqual([reel.itemId]);
  });
});

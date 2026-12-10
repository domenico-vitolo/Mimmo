import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

// Admin SDK → emulators. Must be set before the functions code is imported.
const PROJECT = 'demo-mimmo';
const BUCKET = `${PROJECT}.appspot.com`;
process.env.GCLOUD_PROJECT = PROJECT;
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: PROJECT, storageBucket: BUCKET });
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= '127.0.0.1:9199';

type Mod = typeof import('../src/ingest/ingest');
type Admin = typeof import('../src/lib/admin');
let handleIngest: Mod['handleIngest'];
let admin: Admin;
const enqueued: string[] = [];

const KEY = 'test-ingest-key-0123456789';
const REEL = 'https://www.instagram.com/reel/C9xYz12AbCd/?igsh=abc';

type Part = string | { name: string; type: string; body: string | Buffer };

/** Builds the request the Shortcut's "Get Contents of URL" sends (a Form body). */
async function post(parts: Record<string, Part>, key: string | null = KEY) {
  const form = new FormData();
  for (const [name, part] of Object.entries(parts)) {
    if (typeof part === 'string') form.append(name, part);
    else
      form.append(
        name,
        new Blob([new Uint8Array(Buffer.from(part.body))], { type: part.type }),
        part.name,
      );
  }
  const encoded = new Response(form);
  const headers: Record<string, string> = {
    'content-type': encoded.headers.get('content-type')!,
  };
  if (key !== null) headers['x-mimmo-key'] = key;
  const rawBody = Buffer.from(await encoded.arrayBuffer());
  return handleIngest({ method: 'POST', headers, rawBody }, KEY, { resolve: async (u) => u });
}

const jpeg = (body: string) => ({ name: 'photo.jpg', type: 'image/jpeg', body });
const items = async () => (await admin.db.collection('items').get()).docs;
const card = async (id: string) => (await admin.db.doc(`items/${id}`).get()).data()!;
const content = async (id: string) => (await admin.db.doc(`items/${id}/content/main`).get()).data();

beforeAll(async () => {
  ({ handleIngest } = await import('../src/ingest/ingest'));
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

describe('ingest: the key', () => {
  it.each([
    ['missing', null],
    ['wrong', 'not-the-key'],
  ])('%s key → 401 and nothing saved', async (_label, key) => {
    const res = await post({ text: 'hello' }, key);
    expect(res.httpStatus).toBe(401);
    expect(res.body.status).toBe('error');
    expect(await items()).toHaveLength(0);
  });

  it('refuses everything when no secret is configured', async () => {
    const form = new Response(new URLSearchParams({ text: 'x' }));
    const res = await handleIngest(
      { method: 'POST', headers: { 'x-mimmo-key': '' }, rawBody: Buffer.from(await form.text()) },
      '',
    );
    expect(res.httpStatus).toBe(401);
  });
});

describe('ingest: links and text', () => {
  it('link + text → saved with the text as owner text', async () => {
    const res = await post({
      url: 'https://blog.example.com/post?utm_source=x',
      text: 'read later',
    });
    expect(res).toMatchObject({
      httpStatus: 200,
      body: { status: 'saved', message: 'Saved to Mimmo' },
    });
    expect(await card(res.body.itemId!)).toMatchObject({
      type: 'link',
      status: 'processing',
      normalizedUrl: 'https://blog.example.com/post',
    });
    expect(await content(res.body.itemId!)).toEqual({ ownerText: 'read later' });
  });

  it('reel + copied description → reel with the description as content', async () => {
    const res = await post({ url: REEL, text: 'Pastry shops in Vienna: Demel, Sacher' });
    expect(await card(res.body.itemId!)).toMatchObject({
      type: 'instagram_reel',
      status: 'processing',
    });
    expect(await content(res.body.itemId!)).toMatchObject({
      extractedText: 'Pastry shops in Vienna: Demel, Sacher',
    });
  });

  it.each([
    ['an empty clipboard', ''],
    ['the same link on the clipboard', REEL],
  ])('reel with %s → needs_content', async (_label, text) => {
    const res = await post({ url: REEL, text });
    expect(res.body.status).toBe('saved');
    expect(await card(res.body.itemId!)).toMatchObject({
      type: 'instagram_reel',
      status: 'needs_content',
    });
  });

  it('text only → a verbatim note', async () => {
    const res = await post({ text: '  idea: café list\n' });
    expect(await content(res.body.itemId!)).toEqual({ noteText: '  idea: café list\n' });
  });

  it('the same link again → duplicate with the date', async () => {
    const first = await post({ url: REEL, text: '' });
    const again = await post({ url: 'https://instagram.com/reels/C9xYz12AbCd', text: 'words' });
    expect(again).toMatchObject({
      httpStatus: 200,
      body: {
        status: 'duplicate',
        itemId: first.body.itemId,
        message: expect.stringMatching(/^Already saved on \d{1,2} [A-Z][a-z]{2}$/),
      },
    });
    expect(await items()).toHaveLength(1);
  });

  it('nothing to save → a plain error', async () => {
    const res = await post({ text: ' ' });
    expect(res).toMatchObject({ httpStatus: 400, body: { status: 'error' } });
  });
});

describe('ingest: files', () => {
  it('a PDF → a pdf item with its file stored', async () => {
    const res = await post({
      file: { name: 'paper.pdf', type: 'application/pdf', body: '%PDF-1.4 x' },
    });
    const c = await card(res.body.itemId!);
    expect(c).toMatchObject({ type: 'pdf', status: 'processing' });
    expect(c.files[0]).toMatchObject({ name: 'paper.pdf', kind: 'pdf', size: 10 });
    expect((await admin.bucket().file(c.files[0].path).exists())[0]).toBe(true);
  });

  it('the same PDF again → duplicate, no extra file kept', async () => {
    const pdf = { name: 'a.pdf', type: 'application/pdf', body: '%PDF same' };
    const first = await post({ file: pdf });
    const again = await post({ file: { ...pdf, name: 'b.pdf' } });
    expect(again.body).toMatchObject({ status: 'duplicate', itemId: first.body.itemId });
    expect((await admin.bucket().getFiles())[0]).toHaveLength(1);
  });

  it('a file over 25 MB → 413', async () => {
    const big = {
      name: 'big.pdf',
      type: 'application/pdf',
      body: Buffer.alloc(25 * 1024 * 1024 + 1),
    };
    const res = await post({ file: big });
    expect(res).toEqual({
      httpStatus: 413,
      body: { status: 'error', message: 'File too large (max 25 MB)' },
    });
    expect(await items()).toHaveLength(0);
  });

  it('another file type → 415', async () => {
    const res = await post({ file: { name: 'clip.mov', type: 'video/quicktime', body: 'v' } });
    expect(res.httpStatus).toBe(415);
  });
});

describe('ingest: a 3-photo share (§6.6)', () => {
  const share = async (bodies: string[]) => {
    const replies = [];
    let itemId = '';
    for (const [i, body] of bodies.entries()) {
      const res = await post({
        file: jpeg(body),
        partIndex: String(i),
        totalParts: String(bodies.length),
        itemId,
      });
      if (i === 0) itemId = res.body.itemId!;
      replies.push(res);
    }
    return { replies, itemId };
  };

  it('becomes one item with 3 files, complete after the last part', async () => {
    const first = await post({ file: jpeg('one'), partIndex: '0', totalParts: '3' });
    const id = first.body.itemId!;
    expect(await card(id)).toMatchObject({
      type: 'image',
      status: 'processing',
      proc: { totalParts: 3, receivedParts: 1 },
    });
    await post({ file: jpeg('two'), partIndex: '1', totalParts: '3', itemId: id });
    expect(enqueued).toEqual([]); // queued only once complete
    const last = await post({ file: jpeg('three'), partIndex: '2', totalParts: '3', itemId: id });

    expect(last.body).toEqual({ status: 'saved', itemId: id, message: 'Saved to Mimmo' });
    expect(await items()).toHaveLength(1);
    const c = await card(id);
    expect(c.files).toHaveLength(3);
    expect(c.proc).toMatchObject({ totalParts: 3, receivedParts: 3 });
    expect((await admin.db.collection('dedupe').get()).size).toBe(1);
    expect(enqueued).toEqual([id]);
  });

  it('the same 3 photos again → duplicate, the new item removed', async () => {
    const a = await share(['one', 'two', 'three']);
    const b = await share(['one', 'two', 'three']);
    expect(b.replies[2]!.body).toMatchObject({ status: 'duplicate', itemId: a.itemId });
    expect(enqueued).toEqual([a.itemId]);
    expect(await items()).toHaveLength(1);
    const [left] = await admin.bucket().getFiles();
    expect(left.every((f) => f.name.startsWith(`items/${a.itemId}/`))).toBe(true);
  });

  it('a part for a finished or unknown share → a plain error', async () => {
    const a = await share(['one', 'two']);
    const late = await post({ file: jpeg('x'), partIndex: '1', totalParts: '2', itemId: a.itemId });
    expect(late.body.status).toBe('error');
    const lost = await post({ file: jpeg('x'), partIndex: '1', totalParts: '2', itemId: 'nope' });
    expect(lost.body.status).toBe('error');
  });

  it('more than 10 photos → a plain error', async () => {
    const res = await post({ file: jpeg('x'), partIndex: '0', totalParts: '11' });
    expect(res.body).toEqual({ status: 'error', message: 'Share at most 10 photos at a time' });
  });
});

describe('ingest: adding content to an item (§6.7)', () => {
  it('text on a needs_content reel → processing, content_added', async () => {
    const reel = await post({ url: REEL, text: '' });
    const id = reel.body.itemId!;
    const res = await post({ itemId: id, text: 'Pastry shops in Vienna' });
    expect(res.body).toEqual({ status: 'saved', itemId: id, message: 'Saved to Mimmo' });
    expect(await card(id)).toMatchObject({
      status: 'processing',
      proc: { reason: 'content_added', attempts: 0 },
    });
    expect(await content(id)).toEqual({
      ownerText: 'Pastry shops in Vienna',
      extractedText: 'Pastry shops in Vienna',
    });
  });

  it('appends text after the earlier text, and files to the files', async () => {
    const link = await post({ url: 'https://blog.example.com/a', text: 'first' });
    const id = link.body.itemId!;
    await post({ itemId: id, text: 'second', file: jpeg('screenshot') });
    expect(await content(id)).toEqual({ ownerText: 'first\n\nsecond' });
    expect((await card(id)).files).toHaveLength(1);
  });

  it('an unknown item → a plain error', async () => {
    const res = await post({ itemId: 'doesNotExist', text: 'x' });
    expect(res.body).toEqual({ status: 'error', message: 'That item no longer exists' });
  });
});

describe('ingest: a resent photo part', () => {
  it('is not counted twice', async () => {
    const first = await post({ file: jpeg('one'), partIndex: '0', totalParts: '3' });
    const id = first.body.itemId!;
    await post({ file: jpeg('two'), partIndex: '1', totalParts: '3', itemId: id });
    const again = await post({ file: jpeg('two'), partIndex: '1', totalParts: '3', itemId: id });
    expect(again.body).toEqual({ status: 'saved', itemId: id, message: 'Saved to Mimmo' });
    expect((await card(id)).proc).toMatchObject({ receivedParts: 2, receivedIdx: [0, 1] });
    await post({ file: jpeg('three'), partIndex: '2', totalParts: '3', itemId: id });
    expect((await card(id)).files).toHaveLength(3);
  });
});

describe('ingest: a text-only Form (iOS sends it urlencoded)', () => {
  it('saves a reel with its description', async () => {
    const body = new URLSearchParams({ url: REEL, text: 'Pastry shops in Vienna' });
    const res = await handleIngest(
      {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded; charset=utf-8',
          'x-mimmo-key': KEY,
        },
        rawBody: Buffer.from(body.toString()),
      },
      KEY,
      { resolve: async (u) => u },
    );
    expect(res.body).toMatchObject({ status: 'saved', message: 'Saved to Mimmo' });
    expect(await card(res.body.itemId!)).toMatchObject({
      type: 'instagram_reel',
      status: 'processing',
    });
    expect(await content(res.body.itemId!)).toMatchObject({ ownerText: 'Pastry shops in Vienna' });
  });
});

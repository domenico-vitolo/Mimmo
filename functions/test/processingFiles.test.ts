import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { bookCover, heicPhoto, photo, scannedPdf, textPdf } from './fixtures';

// Admin SDK → emulators. Must be set before the functions code is imported.
const PROJECT = 'demo-mimmo';
const BUCKET = `${PROJECT}.appspot.com`;
const OWNER = 'files-owner-uid';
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

const owner = { uid: OWNER, token: {} } as never;
const card = async (id: string) => (await admin.db.doc(`items/${id}`).get()).data()!;
const content = async (id: string) => (await admin.db.doc(`items/${id}/content/main`).get()).data();
const run = async (id: string, gemini: ReturnType<typeof fakeGemini>, attempt = 1) =>
  processItem(id, (await card(id)).proc.runId as string, attempt, { gemini });
const exists = async (path: string) => (await admin.bucket().file(path).exists())[0];

async function upload(name: string, body: Buffer, contentType: string): Promise<string> {
  const path = `uploads/${OWNER}/${crypto.randomUUID()}/${name}`;
  await admin.bucket().file(path).save(body, { contentType });
  return path;
}
async function saveFiles(files: [string, Buffer, string][], text?: string): Promise<string> {
  const uploadPaths = await Promise.all(files.map(([n, b, m]) => upload(n, b, m)));
  const res = await handleCapture(
    { auth: owner, data: { uploadPaths, ...(text ? { text } : {}) } },
    { resolve: async (u) => u },
  );
  expect(res.status).toBe('saved');
  return res.itemId!;
}

const answer = (over: Record<string, unknown> = {}) => ({
  language: 'en',
  title: 'Thinking, Fast and Slow by Daniel Kahneman',
  summary: 'The cover of the book Thinking, Fast and Slow by Daniel Kahneman.',
  entities: [{ kind: 'book', name: 'Thinking, Fast and Slow', details: 'Daniel Kahneman' }],
  searchTerms: ['kahneman', 'book'],
  topics: [{ topic: 'Books', subtopic: 'Psychology' }],
  extractedText: 'THINKING, FAST AND SLOW\nDaniel Kahneman',
  ...over,
});

beforeAll(async () => {
  admin = await import('../src/lib/admin');
  ({ processItem } = await import('../src/processing/processItem'));
  ({ fakeGemini } = await import('../src/lib/geminiFake'));
  ({ handleCapture } = await import('../src/capture/capture'));
  (await import('../src/processing/enqueue')).setEnqueueForTests(async () => undefined);
});

beforeEach(async () => {
  await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
    { method: 'DELETE' },
  );
  const [files] = await admin.bucket().getFiles();
  await Promise.all(files.map((f) => f.delete({ ignoreNotFound: true })));
});

describe('photos (M5)', () => {
  it('book cover: photo sent to the model, 400 px thumbnail stored, text kept', async () => {
    const id = await saveFiles([['cover.jpg', await bookCover(), 'image/jpeg']]);
    const gemini = fakeGemini([answer()]);
    expect(await run(id, gemini)).toBe('ready');

    const c = await card(id);
    expect(c.type).toBe('image');
    expect(c.title).toBe('Thinking, Fast and Slow by Daniel Kahneman');
    expect(c.entities).toEqual([
      { kind: 'book', name: 'Thinking, Fast and Slow', details: 'Daniel Kahneman' },
    ]);
    expect(c.thumb).toBe(`items/${id}/thumb.jpg`);
    const [thumb] = await admin.bucket().file(c.thumb).download();
    const meta = await sharp(thumb).metadata();
    expect([meta.width, meta.height, meta.format]).toEqual([400, 267, 'jpeg']);
    expect((await content(id))?.extractedText).toBe('THINKING, FAST AND SLOW\nDaniel Kahneman');

    const req = gemini.calls[0]!;
    expect(req.parts[1]).toMatchObject({ inlineData: { mimeType: 'image/jpeg' } });
    expect(JSON.stringify(req.schema)).toContain('extractedText');
  });

  it('HEIC photo: kept as JPEG, original removed, dedupe hash unchanged', async () => {
    const id = await saveFiles([['IMG_0001.HEIC', await heicPhoto(), 'image/heic']]);
    const before = (await card(id)).files[0];
    expect(await run(id, fakeGemini([answer()]))).toBe('ready');

    const [file] = (await card(id)).files;
    expect(file).toMatchObject({
      mime: 'image/jpeg',
      name: 'IMG_0001.jpg',
      sha256: before.sha256,
      width: 2400,
      height: 1600,
    });
    expect(file.path).toMatch(/\.jpg$/);
    expect(await exists(file.path)).toBe(true);
    expect(await exists(before.path)).toBe(false);
  });

  it('3-image Instagram post: all photos sent with the owner text, thumbnail from the first', async () => {
    const id = await saveFiles(
      [
        ['1.png', await photo(1200, 1200, '#111111'), 'image/png'],
        ['2.png', await photo(800, 1000, '#222222'), 'image/png'],
        ['3.png', await photo(1000, 800, '#333333'), 'image/png'],
      ],
      'https://www.instagram.com/p/Post123/ Best bakeries in Lisbon',
    );
    const gemini = fakeGemini([answer({ title: 'Bakeries in Lisbon', extractedText: 'Pastéis' })]);
    expect(await run(id, gemini)).toBe('ready');
    const c = await card(id);
    expect(c.type).toBe('instagram_post');
    expect(c.thumb).toBe(`items/${id}/thumb.jpg`);
    const parts = gemini.calls[0]!.parts;
    expect(parts).toHaveLength(4);
    expect((parts[0] as { text: string }).text).toContain('Best bakeries in Lisbon');
    expect((await content(id))?.extractedText).toBe('Pastéis');
  });

  it('a queued photo already shows its thumbnail', async () => {
    const id = await saveFiles([['cover.jpg', await bookCover(900, 1200), 'image/jpeg']]);
    expect(await run(id, fakeGemini(['quota']))).toBe('queued');
    expect((await card(id)).thumb).toBe(`items/${id}/thumb.jpg`);
  });
});

describe('PDFs (M5)', () => {
  it('text PDF: text layer read locally, first page thumbnail, page count', async () => {
    const lines = Array.from({ length: 8 }, (_, i) => `${i}. Sleep spindles predict memory gains.`);
    const id = await saveFiles([['paper.pdf', textPdf(lines), 'application/pdf']]);
    const gemini = fakeGemini([
      answer({ title: 'Sleep and memory consolidation', extractedText: 'ignored' }),
    ]);
    expect(await run(id, gemini)).toBe('ready');

    const c = await card(id);
    expect(c.type).toBe('pdf');
    expect(c.thumb).toBe(`items/${id}/thumb.jpg`);
    expect(c.files[0].pages).toBe(1);
    expect(gemini.calls[0]!.parts).toHaveLength(1); // text only, no file sent
    expect((gemini.calls[0]!.parts[0] as { text: string }).text).toContain(
      'PDF title (from its metadata):\nSleep and memory consolidation',
    );
    expect((await content(id))?.extractedText).toContain('Sleep spindles predict memory gains.');
    expect(gemini.embedCalls[0]).toContain('Sleep spindles');
  });

  it('scanned PDF: the file goes to the model, its transcription is stored', async () => {
    const id = await saveFiles([['scan.pdf', await scannedPdf(), 'application/pdf']]);
    const gemini = fakeGemini([
      answer({ title: 'Lease agreement', extractedText: 'LEASE AGREEMENT\nBetween…' }),
    ]);
    expect(await run(id, gemini)).toBe('ready');
    expect(gemini.calls[0]!.parts[1]).toMatchObject({
      inlineData: { mimeType: 'application/pdf' },
    });
    expect((await content(id))?.extractedText).toBe('LEASE AGREEMENT\nBetween…');
    expect((await card(id)).thumb).toBe(`items/${id}/thumb.jpg`);
  });

  it('a broken PDF fails at once with a plain reason', async () => {
    const id = await saveFiles([
      ['bad.pdf', Buffer.from('%PDF-1.4 nothing here'), 'application/pdf'],
    ]);
    expect(await run(id, fakeGemini())).toBe('failed');
    expect((await card(id)).proc.lastError).toBe('Couldn’t read this PDF');
  });
});

describe('YouTube (M5)', () => {
  const saveVideo = async () => {
    const res = await handleCapture(
      { auth: owner, data: { text: 'https://youtu.be/abc123XYZ' } },
      { resolve: async (u) => u },
    );
    return res.itemId!;
  };

  it('video read by the model; ytimg thumbnail link; detailed summary stored', async () => {
    const id = await saveVideo();
    const gemini = fakeGemini([
      answer({ title: 'How sourdough works', extractedText: 'Long summary' }),
    ]);
    expect(await run(id, gemini)).toBe('ready');
    const c = await card(id);
    expect(c.type).toBe('youtube');
    expect(c.thumb).toBe('https://i.ytimg.com/vi/abc123XYZ/hqdefault.jpg');
    expect(gemini.calls[0]!.lowMediaResolution).toBe(true);
    expect(gemini.calls[0]!.parts[1]).toEqual({
      fileData: { fileUri: 'https://www.youtube.com/watch?v=abc123XYZ' },
    });
    expect((await content(id))?.extractedText).toBe('Long summary');
  });

  it('a video over the token limit fails at once: "Too long to process"', async () => {
    const { GeminiError } = await import('../src/lib/gemini');
    const id = await saveVideo();
    const over = new GeminiError(
      'Gemini 400: The input token count (1500000) exceeds the maximum number of tokens allowed (1048576).',
    );
    expect(await run(id, fakeGemini([over]))).toBe('failed');
    const c = await card(id);
    expect(c.proc.lastError).toBe('Too long to process');
    expect(c.thumb).toBe('https://i.ytimg.com/vi/abc123XYZ/hqdefault.jpg');
  });
});

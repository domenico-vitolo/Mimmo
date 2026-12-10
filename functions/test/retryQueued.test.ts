import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

// Admin SDK → emulators. Must be set before the functions code is imported.
const PROJECT = 'demo-mimmo';
const BUCKET = `${PROJECT}.appspot.com`;
process.env.GCLOUD_PROJECT = PROJECT;
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: PROJECT, storageBucket: BUCKET });
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= '127.0.0.1:9199';
process.env.OWNER_UID = 'retry-owner-uid';

type Admin = typeof import('../src/lib/admin');
let admin: Admin;
let retryDue: (typeof import('../src/processing/retryQueued'))['retryDue'];
let Timestamp: (typeof import('firebase-admin/firestore'))['Timestamp'];
let fileKey: (typeof import('../src/items/dedupeKey'))['fileKey'];
let dedupeDocId: (typeof import('../src/items/dedupeKey'))['dedupeDocId'];
const enqueued: string[] = [];

const card = async (id: string) => (await admin.db.doc(`items/${id}`).get()).data();
const twoHoursAgo = () => Timestamp.fromMillis(Date.now() - 2 * 60 * 60 * 1000);

/** Writes an item card directly, as M2/M3 left it. */
async function seed(over: Record<string, unknown> = {}, proc: Record<string, unknown> = {}) {
  const ref = admin.db.collection('items').doc();
  await ref.set({
    type: 'note',
    status: 'processing',
    createdAt: twoHoursAgo(),
    updatedAt: twoHoursAgo(),
    titleSetByOwner: false,
    entities: [],
    topicIds: [],
    files: [],
    ...over,
    proc: { attempts: 0, lastError: null, nextAttemptAt: null, reason: 'new', ...proc },
  });
  return ref.id;
}

const photo = (sha256: string) => ({
  path: `items/x/${sha256}.jpg`,
  kind: 'image',
  mime: 'image/jpeg',
  size: 1,
  sha256,
  name: 'a.jpg',
});

beforeAll(async () => {
  admin = await import('../src/lib/admin');
  ({ retryDue } = await import('../src/processing/retryQueued'));
  ({ Timestamp } = await import('firebase-admin/firestore'));
  ({ fileKey, dedupeDocId } = await import('../src/items/dedupeKey'));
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

describe('retryQueued safety net', () => {
  it('back-fills old processing items (photos and PDFs too, M5) with a new run, skipping fresh ones', async () => {
    const note = await seed();
    const fresh = await seed({ updatedAt: Timestamp.now() });
    const pdf = await seed({ type: 'pdf', files: [{ ...photo('p'), kind: 'pdf' }] });

    expect(await retryDue()).toEqual({ queued: 0, shares: 0, stalled: 2, failed: 0 });
    expect(enqueued.sort()).toEqual([note, pdf].sort());
    const c = (await card(note))!;
    expect(c.proc).toMatchObject({ stalls: 1, runId: expect.any(String) });
    expect(c.updatedAt.toMillis()).toBeGreaterThan(Date.now() - 60_000);
    expect(enqueued).not.toContain(fresh);

    enqueued.length = 0;
    expect(await retryDue()).toEqual({ queued: 0, shares: 0, stalled: 0, failed: 0 });
  });

  it('marks a run that keeps stalling as failed', async () => {
    const id = await seed({}, { stalls: 3 });
    expect((await retryDue()).failed).toBe(1);
    expect(await card(id)).toMatchObject({
      status: 'failed',
      proc: { lastError: 'The AI couldn’t process this item' },
    });
    expect(enqueued).toEqual([]);
  });

  it('finishes a stalled photo share with what arrived', async () => {
    const id = await seed(
      { type: 'image', files: [photo('aa')] },
      { totalParts: 3, receivedParts: 1, receivedIdx: [0] },
    );
    expect((await retryDue()).shares).toBe(1);
    expect(enqueued).toEqual([id]);
    expect((await card(id))!.proc).toMatchObject({ totalParts: 1, runId: expect.any(String) });
    const dedupe = await admin.db.doc(`dedupe/${dedupeDocId(fileKey(['aa']))}`).get();
    expect(dedupe.data()).toMatchObject({ itemId: id });
  });

  it('removes a stalled share whose photos were already saved', async () => {
    const first = await seed({ type: 'image', status: 'ready', files: [photo('bb')] });
    const key = fileKey(['bb']);
    await admin.db.doc(`dedupe/${dedupeDocId(key)}`).set({ itemId: first, key });
    const dup = await seed(
      { type: 'image', files: [photo('bb')] },
      { totalParts: 2, receivedParts: 1, receivedIdx: [0] },
    );
    expect((await retryDue()).shares).toBe(1);
    expect(await card(dup)).toBeUndefined();
    expect(await card(first)).toBeDefined();
    expect(enqueued).toEqual([]);
  });
});

import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

// Admin SDK → emulators. Must be set before the functions code is imported.
const PROJECT = 'demo-mimmo';
const OWNER = 'recall-owner-uid';
process.env.GCLOUD_PROJECT = PROJECT;
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: PROJECT });
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.OWNER_UID = OWNER;

type Admin = typeof import('../src/lib/admin');
type RecallMod = typeof import('../src/recall/recall');
let admin: Admin;
let recallMod: RecallMod;
let fakeGemini: (typeof import('../src/lib/geminiFake'))['fakeGemini'];
let FieldValue: typeof import('firebase-admin/firestore').FieldValue;
let Timestamp: typeof import('firebase-admin/firestore').Timestamp;
let clearTopicCache: () => void;

const owner = { uid: OWNER, token: {} } as never;

/** Writes a processed item: card, content, index (as processItem would). */
async function seed(
  id: string,
  opts: {
    type: string;
    title: string;
    terms: string[];
    noteText?: string;
    extractedText?: string;
    topicIds?: string[];
    day: number;
    noCard?: boolean;
  },
) {
  const createdAt = Timestamp.fromDate(new Date(Date.UTC(2026, 11, opts.day)));
  if (!opts.noCard) {
    await admin.db.doc(`items/${id}`).set({
      type: opts.type,
      status: 'ready',
      title: opts.title,
      titleSetByOwner: false,
      summary: `About ${opts.title}`,
      entities: [],
      topicIds: opts.topicIds ?? [],
      files: [],
      createdAt,
      updatedAt: createdAt,
      ...(opts.type === 'instagram_reel'
        ? { sourceUrl: `https://www.instagram.com/reel/${id}/` }
        : {}),
      proc: { attempts: 1, reason: 'new' },
    });
    await admin.db.doc(`items/${id}/content/main`).set({
      ...(opts.noteText ? { noteText: opts.noteText } : {}),
      ...(opts.extractedText ? { extractedText: opts.extractedText } : {}),
    });
  }
  const v = Array.from({ length: 768 }, (_, i) => ((id.length * 7 + i) % 11) + 1);
  await admin.db.doc(`itemIndex/${id}`).set({
    embedding: FieldValue.vector(v),
    searchTerms: opts.terms,
    topicIds: opts.topicIds ?? [],
    type: opts.type,
    createdAt,
  });
}

/** Runs recall and records the chunks sent to the app. */
async function ask(question: string, gemini: ReturnType<typeof fakeGemini>, chatId?: string) {
  const chunks: unknown[] = [];
  const res = await recallMod.handleRecall(
    { auth: owner, data: { question, ...(chatId ? { chatId } : {}) } },
    { gemini, send: (c) => chunks.push(c) },
  );
  return { res, chunks };
}

const messages = async (chatId: string) =>
  (await admin.db.collection(`chats/${chatId}/messages`).orderBy('createdAt').get()).docs.map(
    (d) => ({
      id: d.id,
      ...d.data(),
    }),
  ) as Record<string, unknown>[];

beforeAll(async () => {
  admin = await import('../src/lib/admin');
  recallMod = await import('../src/recall/recall');
  ({ fakeGemini } = await import('../src/lib/geminiFake'));
  ({ FieldValue, Timestamp } = await import('firebase-admin/firestore'));
  ({ clearTopicCache } = await import('../src/recall/retrieve'));
});

beforeEach(async () => {
  clearTopicCache();
  await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,
    { method: 'DELETE' },
  );
  await admin.db
    .doc('topics/pastry')
    .set({ name: 'Pastry shops', nameKey: 'pastry shop', parentId: null, itemCount: 1 });
  await admin.db
    .doc('topics/faith')
    .set({ name: 'Faith', nameKey: 'faith', parentId: null, itemCount: 2 });
  await seed('reel1', {
    type: 'instagram_reel',
    title: 'Konditoreien in Vienna',
    terms: ['konditorei', 'pastry shop', 'pasticceria', 'vienna'],
    extractedText: 'Café Demel and Sacher serve the best cakes.',
    topicIds: ['pastry'],
    day: 3,
  });
  await seed('note1', {
    type: 'note',
    title: 'Doubt and faith',
    terms: ['god', 'faith', 'doubt'],
    noteText: 'Doubt is part of faith.\nI keep coming back to this.',
    topicIds: ['faith'],
    day: 4,
  });
  await seed('gone1', { type: 'note', title: 'Deleted', terms: ['pastry'], day: 5, noCard: true });
});

describe('recall: a new chat', () => {
  it('saves the chat and both messages, streams the answer without the sources line', async () => {
    const gemini = fakeGemini();
    gemini.streamScript.push(
      'Yes — **Café Demel** and **Sacher** in Vienna.\n<<<SOURCES>>>\n{"match":"direct","sources":["S9","S1","S1"],"closest":[]}',
    );
    const { res, chunks } = await ask('Recall me if I have some good pastry shops saved', gemini);

    expect(chunks[0]).toEqual({ chatId: res.chatId });
    const shown = chunks
      .slice(1)
      .map((c) => (c as { text: string }).text)
      .join('');
    expect(shown).toBe('Yes — **Café Demel** and **Sacher** in Vienna.\n');
    expect(shown).not.toContain('<<<');

    // candidates: the reel (words + topic + meaning) first; the deleted item is skipped
    const prompt = gemini.streamCalls[0]!.turns[0]!.text;
    expect(prompt).toMatch(/\[S1\] Instagram reel[^\n]*\nTitle: Konditoreien in Vienna/);
    expect(prompt).not.toContain('Deleted');
    expect(gemini.embedCalls[0]).toBe(
      'task: search result | query: Recall me if I have some good pastry shops saved',
    );

    // invented S9 dropped, repeat removed
    expect(res).toMatchObject({ match: 'direct', sourceItemIds: ['reel1'], closestItemIds: [] });
    const chat = (await admin.db.doc(`chats/${res.chatId}`).get()).data()!;
    expect(chat.title).toBe('Recall me if I have some good pastry shops saved');
    const msgs = await messages(res.chatId);
    expect(msgs).toHaveLength(2);
    expect(msgs[0]).toMatchObject({
      role: 'user',
      text: 'Recall me if I have some good pastry shops saved',
    });
    expect(msgs[1]).toMatchObject({
      id: res.messageId,
      role: 'assistant',
      text: 'Yes — **Café Demel** and **Sacher** in Vienna.',
      match: 'direct',
      sourceItemIds: ['reel1'],
      closestItemIds: [],
    });
    expect(msgs[1]!.failed).toBeUndefined();
  });

  it('keeps notes whole in the prompt and records match = none with closest items', async () => {
    const gemini = fakeGemini();
    gemini.streamScript.push(
      'Nothing saved on this.\n<<<SOURCES>>>\n{"match":"none","sources":["S1"],"closest":["S2","S1"]}',
    );
    const { res } = await ask('my thoughts about god', gemini);
    const prompt = gemini.streamCalls[0]!.turns[0]!.text;
    expect(prompt).toContain('Doubt is part of faith.\nI keep coming back to this.');
    expect(res.match).toBe('none');
    expect(res.sourceItemIds).toEqual([]);
    expect(res.closestItemIds).toHaveLength(2);
  });

  it('the default fake answer cites real candidates (keyless local runs)', async () => {
    const { res } = await ask('faith', fakeGemini());
    expect(res.sourceItemIds).toContain('note1');
  });
});

describe('recall: errors', () => {
  it('AI quota → the clear in-chat message, saved; nothing queued', async () => {
    const gemini = fakeGemini();
    gemini.streamScript.push('quota');
    const { res } = await ask('pastry', gemini);
    expect(res).toMatchObject({ failed: true, sourceItemIds: [], text: recallMod.QUOTA_REPLY });
    const msgs = await messages(res.chatId);
    expect(msgs[1]).toMatchObject({ role: 'assistant', text: recallMod.QUOTA_REPLY, failed: true });
  });

  it('quota on the question embedding gives the same message', async () => {
    const { res } = await ask('pastry', fakeGemini([], ['quota']));
    expect((await messages(res.chatId))[1]!.text).toBe(recallMod.QUOTA_REPLY);
  });

  it('a broken answer stream → a generic error message', async () => {
    const gemini = fakeGemini();
    gemini.streamScript.push('error');
    const { res } = await ask('pastry', gemini);
    expect((await messages(res.chatId))[1]).toMatchObject({
      text: recallMod.ERROR_REPLY,
      failed: true,
    });
  });

  it('only the owner, only real questions and chats', async () => {
    const g = fakeGemini();
    const send = () => undefined;
    await expect(
      recallMod.handleRecall(
        { auth: { uid: 'stranger', token: {} } as never, data: { question: 'x' } },
        { gemini: g, send },
      ),
    ).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(
      recallMod.handleRecall({ auth: owner, data: { question: '  ' } }, { gemini: g, send }),
    ).rejects.toMatchObject({
      code: 'invalid-argument',
    });
    await expect(
      recallMod.handleRecall(
        { auth: owner, data: { question: 'x', chatId: 'nope' } },
        { gemini: g, send },
      ),
    ).rejects.toMatchObject({ code: 'not-found' });
  });
});

describe('recall: an existing chat', () => {
  it('adds the new question and answer to the same chat', async () => {
    const first = await ask('pastry', fakeGemini());
    const second = await ask('faith', fakeGemini(), first.res.chatId);
    expect(second.res.chatId).toBe(first.res.chatId);
    expect(second.chunks[0]).toEqual({ chatId: first.res.chatId });
    expect((await messages(first.res.chatId)).map((m) => m.role)).toEqual([
      'user',
      'assistant',
      'user',
      'assistant',
    ]);
  });

  it('a follow-up: previous question in retrieval, previous sources always candidates, history in the prompt', async () => {
    const g1 = fakeGemini();
    g1.streamScript.push(
      'You wrote about doubt.\n<<<SOURCES>>>\n{"match":"direct","sources":["S1"],"closest":[]}',
    );
    const first = await ask('my thoughts about god', g1);
    expect(first.res.sourceItemIds).toEqual(['note1']);

    // With note1 gone from the search index, only the previous sources can bring it back.
    await admin.db.doc('itemIndex/note1').delete();
    const g2 = fakeGemini();
    g2.streamScript.push(
      'This one.\n<<<SOURCES>>>\n{"match":"direct","sources":["S1"],"closest":[]}',
    );
    await ask('show me the second note in full', g2, first.res.chatId);
    expect(g2.embedCalls[0]).toBe(
      'task: search result | query: show me the second note in full\nmy thoughts about god',
    );
    const { turns } = g2.streamCalls[0]!;
    expect(turns.map((t) => t.role)).toEqual(['user', 'model', 'user']);
    expect(turns[0]!.text).toBe('my thoughts about god');
    expect(turns[1]!.text).toMatch(
      /^You wrote about doubt\.\n<<<SOURCES>>>\n\{"match":"direct","sources":\["S\d+"\]/,
    );
    expect(turns[2]!.text).toContain('Doubt is part of faith.');
    // each answer records the question it answers
    const saved = await messages(first.res.chatId);
    expect(saved[1]!.replyTo).toBe(saved[0]!.id);
    expect(saved[3]!.replyTo).toBe(saved[2]!.id);
  });

  it('a failed answer is left out of the next prompt', async () => {
    const g1 = fakeGemini();
    g1.streamScript.push('quota');
    const first = await ask('pastry', g1);
    const g2 = fakeGemini();
    await ask('pastry again', g2, first.res.chatId);
    expect(g2.streamCalls[0]!.turns).toHaveLength(1);
  });

  it('match = none is saved with the closest items, which a follow-up keeps as candidates', async () => {
    const g1 = fakeGemini();
    g1.streamScript.push(
      'Nothing saved on this.\n<<<SOURCES>>>\n{"match":"none","sources":[],"closest":["S1"]}',
    );
    const first = await ask('pastry in Naples', g1);
    expect(first.res).toMatchObject({ match: 'none', sourceItemIds: [] });
    const closest = first.res.closestItemIds;
    expect(closest).toHaveLength(1);
    const saved = (await messages(first.res.chatId))[1]!;
    expect(saved).toMatchObject({ match: 'none', closestItemIds: closest });

    const g2 = fakeGemini();
    await ask('xyzzy', g2, first.res.chatId);
    expect(g2.streamCalls[0]!.turns[1]!.text).toContain('"match":"none"');
    const prompt = g2.streamCalls[0]!.turns.at(-1)!.text;
    const title = closest[0] === 'reel1' ? 'Konditoreien in Vienna' : 'Doubt and faith';
    expect(prompt).toContain(`Title: ${title}`);
  });
});

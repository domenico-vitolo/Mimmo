import { FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { config } from '@mimmo/shared/config';
import type { Message, RecallChunk, RecallRequest, RecallResponse } from '@mimmo/shared/types/chat';
import { db } from '../lib/admin';
import { QuotaError, type Gemini } from '../lib/gemini';
import { GEMINI_API_KEY, gemini } from '../lib/geminiClient';
import { requireOwner } from '../lib/owner';
import { loadCandidates } from './candidates';
import { NO_HISTORY, loadHistory } from './history';
import { recallRequest } from './prompt';
import { retrieve } from './retrieve';
import { SourcesSplitter, parseSources } from './sourcesSplitter';

export const QUOTA_REPLY = 'Mimmo’s AI limit is used up for today — try again later';
export const ERROR_REPLY = 'Something went wrong while answering — try again';

export interface RecallDeps {
  gemini: Gemini;
  /** Sends one chunk to the app (no-op when the caller doesn't stream). */
  send: (chunk: RecallChunk) => unknown;
}

const chats = () => db.collection('chats');

/**
 * Recall (TDD §9): chat (new or existing) → user message saved first → chat id
 * sent → retrieval → streamed answer, held back at `<<<SOURCES>>>` → sources
 * checked against the candidates → assistant message saved.
 */
export async function recall(
  { chatId, question }: { chatId?: string; question: string },
  deps: RecallDeps,
): Promise<RecallResponse> {
  const chat = chatId ? chats().doc(chatId) : chats().doc();
  let history = NO_HISTORY;
  if (chatId) {
    // The chat so far is read before the new question is saved (follow-ups, M8).
    const [snap, past] = await Promise.all([chat.get(), loadHistory(chat)]);
    if (!snap.exists) throw new HttpsError('not-found', 'That chat no longer exists');
    history = past;
    await chat.update({ updatedAt: FieldValue.serverTimestamp() });
  } else {
    await chat.create({
      title: question.slice(0, 200),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  }
  const userMessage: Message = {
    role: 'user',
    text: question,
    createdAt: FieldValue.serverTimestamp(),
  };
  const asked = await chat.collection('messages').add(userMessage);
  await deps.send({ chatId: chat.id });

  let answer: Omit<Message, 'createdAt'>;
  try {
    const candidates = await loadCandidates(await retrieve(deps.gemini, question, history));
    const splitter = new SourcesSplitter();
    const request = recallRequest(question, candidates, history.messages);
    for await (const piece of deps.gemini.streamText(request)) {
      const show = splitter.push(piece);
      if (show) await deps.send({ text: show });
    }
    const end = splitter.end();
    if (end.rest) await deps.send({ text: end.rest });
    const refs = new Map(candidates.map((c) => [c.ref, c.itemId]));
    const parsed = parseSources(end.tail, refs, config.maxClosest);
    if (end.tail === null) logger.warn('recall: answer had no sources line', { chatId: chat.id });
    answer = {
      role: 'assistant',
      text: end.answer,
      match: parsed.match,
      sourceItemIds: parsed.sources,
      closestItemIds: parsed.closest,
    };
  } catch (err) {
    // Nothing is queued for chats (TDD §9.3): the reason is the reply.
    const quota = err instanceof QuotaError;
    logger.warn('recall: no answer', { chatId: chat.id, quota, error: (err as Error).message });
    answer = {
      role: 'assistant',
      text: quota ? QUOTA_REPLY : ERROR_REPLY,
      match: 'direct',
      sourceItemIds: [],
      closestItemIds: [],
      failed: true,
    };
  }

  const ref = chat.collection('messages').doc();
  const batch = db.batch();
  batch.set(ref, { ...answer, replyTo: asked.id, createdAt: FieldValue.serverTimestamp() });
  batch.update(chat, { updatedAt: FieldValue.serverTimestamp() });
  await batch.commit();
  return {
    chatId: chat.id,
    messageId: ref.id,
    match: answer.match!,
    sourceItemIds: answer.sourceItemIds!,
    closestItemIds: answer.closestItemIds!,
    ...(answer.failed ? { failed: true, text: answer.text } : {}),
  };
}

/** `recall` handler: owner check → validate → service. */
export async function handleRecall(
  request: Pick<CallableRequest, 'auth' | 'data'>,
  deps: RecallDeps,
): Promise<RecallResponse> {
  requireOwner(request);
  const data = (request.data ?? {}) as Partial<RecallRequest>;
  const question = typeof data.question === 'string' ? data.question.trim() : '';
  if (!question) throw new HttpsError('invalid-argument', 'Type a question first');
  if (question.length > config.maxQuestionChars) {
    throw new HttpsError('invalid-argument', 'That question is too long');
  }
  const chatId = data.chatId;
  if (chatId !== undefined && (typeof chatId !== 'string' || !/^[A-Za-z0-9]{1,64}$/.test(chatId))) {
    throw new HttpsError('invalid-argument', 'Something went wrong — try again');
  }
  return recall({ question, ...(chatId ? { chatId } : {}) }, deps);
}

/** Streaming callable (TDD §9, §3.2). */
export const recallFn = onCall(
  { secrets: [GEMINI_API_KEY], timeoutSeconds: 180, memory: '512MiB' },
  (request, response) =>
    handleRecall(request, {
      gemini: gemini(),
      send: (chunk) => response?.sendChunk(chunk),
    }),
);

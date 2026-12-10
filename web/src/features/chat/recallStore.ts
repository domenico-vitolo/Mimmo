import { useSyncExternalStore } from 'react';
import type { Message, RecallChunk, RecallRequest, RecallResponse } from '@mimmo/shared/types/chat';

/**
 * The answer being streamed, per chat. It lives outside the screens because the
 * Home ask bar starts the stream and the chat screen shows it (TDD §10.1): the
 * stream must survive the navigation in between.
 */
export interface PendingAnswer {
  question: string;
  /** Messages the chat already held when this was asked: only later ones belong to it. */
  after: number;
  text: string;
  status: 'waiting' | 'streaming' | 'done' | 'error';
  /** Saved assistant message: once it's in the chat's messages, this entry is no longer shown. */
  messageId?: string;
  /** From the final reply, so sources show without waiting for the database listener. */
  match?: RecallResponse['match'];
  sourceItemIds?: string[];
  closestItemIds?: string[];
  error?: string;
  /**
   * Set a while after the call ended without the saved answer showing up (server
   * gone, listener stuck): the composer stops waiting for it (M8 review).
   */
  stale?: boolean;
}

/** How long after a call ends the composer keeps waiting for its saved answer. */
const STALE_MS = 190_000; // longer than the function's 180 s

/** The parts of the callable's `.stream()` the store needs (faked in tests). */
export type RecallStream = (data: RecallRequest) => Promise<{
  stream: AsyncIterable<RecallChunk>;
  data: Promise<RecallResponse>;
}>;

const pending = new Map<string, PendingAnswer>();
const listeners = new Set<() => void>();

function set(chatId: string, next: PendingAnswer) {
  pending.set(chatId, next);
  listeners.forEach((l) => l());
}

function patch(chatId: string, change: (p: PendingAnswer) => Partial<PendingAnswer>) {
  const p = pending.get(chatId);
  if (p) set(chatId, { ...p, ...change(p) });
}

/** What the app shows when the call itself fails. */
export function recallErrorMessage(err: unknown): string {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 'No connection — try again.';
  const e = err as { code?: string; message?: string };
  if (e.code === 'functions/invalid-argument' || e.code === 'functions/not-found') {
    return e.message ?? 'Something went wrong — try again.';
  }
  return 'Something went wrong — try again.';
}

/**
 * Asks Mimmo — a new chat, or a follow-up in `chatId` that already holds `after`
 * messages (M8). Resolves with the chat id as soon as the server sends it (the
 * caller then opens `/chat/:id`) and keeps streaming into the store. Rejects only
 * when the call fails before the chat exists.
 */
export function startRecall(
  call: RecallStream,
  question: string,
  chatId?: string,
  after = 0,
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    let id: string | null = null;
    const opened = (cid: string) => {
      if (id) return;
      id = cid;
      set(cid, { question, after, text: '', status: 'waiting' });
      resolve(cid);
    };
    void (async () => {
      try {
        const { stream, data } = await call({ question, ...(chatId ? { chatId } : {}) });
        data.catch(() => undefined); // read below; avoids an unhandled rejection if the stream throws first
        for await (const chunk of stream) {
          if ('chatId' in chunk) opened(chunk.chatId);
          else if (id) patch(id, (p) => ({ text: p.text + chunk.text, status: 'streaming' }));
        }
        const res = await data;
        opened(res.chatId);
        patch(res.chatId, () =>
          res.failed
            ? {
                status: 'error',
                messageId: res.messageId,
                error: res.text ?? recallErrorMessage(null),
              }
            : {
                status: 'done',
                messageId: res.messageId,
                match: res.match,
                sourceItemIds: res.sourceItemIds,
                closestItemIds: res.closestItemIds,
              },
        );
      } catch (err) {
        if (id) patch(id, () => ({ status: 'error', error: recallErrorMessage(err) }));
        else reject(err);
      }
      if (id) {
        const mine = pending.get(id);
        setTimeout(() => {
          if (id && pending.get(id) === mine) patch(id, () => ({ stale: true }));
        }, STALE_MS);
      }
    })();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Live pending answer of one chat (undefined when none). */
export function usePendingAnswer(chatId: string): PendingAnswer | undefined {
  return useSyncExternalStore(subscribe, () => pending.get(chatId));
}

/** Drops a finished entry once its saved message is on screen. */
export function clearPendingAnswer(chatId: string): void {
  if (pending.delete(chatId)) listeners.forEach((l) => l());
}

/** Test hook. */
export function pendingAnswer(chatId: string): PendingAnswer | undefined {
  return pending.get(chatId);
}

type Listed = Pick<Message, 'role' | 'text'> & { id: string };

/** The messages saved since the pending question was asked. */
const newSince = (list: Listed[], pending: Pick<PendingAnswer, 'after'>) =>
  list.slice(pending.after);

/** True when the chat already holds a saved answer to the pending question. */
export function isAnswered(
  list: Listed[],
  pending: Pick<PendingAnswer, 'question' | 'after' | 'messageId'>,
): boolean {
  if (pending.messageId && list.some((m) => m.id === pending.messageId)) return true;
  const later = newSince(list, pending);
  const asked = later.findLastIndex((m) => m.role === 'user' && m.text === pending.question);
  return asked >= 0 && later.slice(asked + 1).some((m) => m.role === 'assistant');
}

/** True once the pending question is among the saved messages (until then the store's copy shows). */
export function isQuestionSaved(list: Listed[], pending: Pick<PendingAnswer, 'after'>): boolean {
  return newSince(list, pending).some((m) => m.role === 'user');
}

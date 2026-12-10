import type { DocumentReference } from 'firebase-admin/firestore';
import { config } from '@mimmo/shared/config';
import type { Message } from '@mimmo/shared/types/chat';

/** One earlier exchange's message, as the follow-up needs it. */
export type PastMessage = Pick<
  Message,
  'role' | 'text' | 'match' | 'sourceItemIds' | 'closestItemIds' | 'failed' | 'replyTo'
> & { id?: string };

/** What a follow-up takes from the chat so far (TDD §9.1 steps 1 and 5, §9.2). */
export interface History {
  /** The last answered messages, oldest first, user/assistant pairs (≤ 6). */
  messages: PastMessage[];
  /** The previous answered question, added to the retrieval text. */
  previousQuestion?: string;
  /** The previous answer's sources (its closest items when nothing matched). */
  previousSources: string[];
}

export const NO_HISTORY: History = { messages: [], previousSources: [] };

/** The ids an answer pointed at: its sources, or its closest items when nothing matched. */
export const answerIds = (m: PastMessage): string[] =>
  m.sourceItemIds?.length ? m.sourceItemIds : (m.closestItemIds ?? []);

/**
 * Keeps only questions with a real answer, so turns alternate user/model: a failed
 * answer (AI limit, error) and its question are left out, as is a question whose
 * answer never arrived. Each answer finds its question by `replyTo` (overlapping
 * calls save Q1, Q2, A1, A2), else the message just before it (older chats).
 * Then the last `recallHistoryMessages` (M7 note).
 */
export function shapeHistory(oldestFirst: PastMessage[]): History {
  const questions = new Map(
    oldestFirst.flatMap((m) => (m.role === 'user' && m.id ? [[m.id, m] as const] : [])),
  );
  const pairs: PastMessage[] = [];
  oldestFirst.forEach((m, i) => {
    if (m.role !== 'assistant' || m.failed) return;
    const before = oldestFirst[i - 1];
    const question = m.replyTo
      ? questions.get(m.replyTo)
      : before?.role === 'user'
        ? before
        : undefined;
    if (question) pairs.push(question, m);
  });
  const messages = pairs.slice(-config.recallHistoryMessages);
  const lastAnswer = messages.at(-1);
  return {
    messages,
    ...(messages.length ? { previousQuestion: messages.at(-2)!.text } : {}),
    previousSources: lastAnswer ? answerIds(lastAnswer).slice(0, config.recallFollowupSources) : [],
  };
}

/** Reads the chat's newest messages (before the new question is saved). */
export async function loadHistory(chat: DocumentReference): Promise<History> {
  const snap = await chat
    .collection('messages')
    .orderBy('createdAt', 'desc')
    .limit(config.recallHistoryScan)
    .get();
  return shapeHistory(snap.docs.map((d) => ({ id: d.id, ...(d.data() as PastMessage) })).reverse());
}

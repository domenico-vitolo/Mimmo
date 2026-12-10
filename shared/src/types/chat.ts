/** `chats/{chatId}` (TDD §5.5). `T` is the timestamp type of the SDK reading it. */
export interface Chat<T = unknown> {
  /** The first question. */
  title: string;
  createdAt: T;
  updatedAt: T;
}

export type MessageMatch = 'direct' | 'none';

/** `chats/{chatId}/messages/{messageId}` (TDD §5.5). */
export interface Message<T = unknown> {
  role: 'user' | 'assistant';
  text: string;
  /** Assistant only. */
  match?: MessageMatch;
  /** Assistant only: every source, in order (the app shows 10 + "Show more", D7). */
  sourceItemIds?: string[];
  closestItemIds?: string[];
  /**
   * Assistant only: id of the user message it answers (M8). Pairs questions and
   * answers even when two calls overlap in one chat; older messages lack it.
   */
  replyTo?: string;
  /** Assistant only: the answer couldn't be made (AI limit, error); `text` says why. */
  failed?: boolean;
  createdAt: T;
}

/** Request of the `recall` streaming callable (TDD §9). No `chatId` → a new chat. */
export interface RecallRequest {
  chatId?: string;
  question: string;
}

/** One streamed chunk: first the chat id, then pieces of the answer text. */
export type RecallChunk = { chatId: string } | { text: string };

/** Final reply of `recall` (TDD §9.3). */
export interface RecallResponse {
  chatId: string;
  messageId: string;
  match: MessageMatch;
  sourceItemIds: string[];
  closestItemIds: string[];
  failed?: boolean;
  /** With `failed`: the reason, as saved in the message (the app shows it at once). */
  text?: string;
}

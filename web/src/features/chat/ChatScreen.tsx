import { useEffect, useRef } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, CircleAlert } from 'lucide-react';
import { useChat, type MessageEntry } from '../../lib/chats';
import { Markdown } from './Markdown';
import { ChatComposer } from './ChatComposer';
import { ClosestSources, Sources } from './Sources';
import { scrollChatToEnd, useOpenAtEnd } from './useOpenAtEnd';
import {
  clearPendingAnswer,
  isAnswered,
  isQuestionSaved,
  usePendingAnswer,
  type PendingAnswer,
} from './recallStore';
import './Chat.css';

/** The 3-dot typing indicator (MASTER §1 Motion). */
function Typing() {
  return (
    <div className="typing" role="status" aria-label="Mimmo is answering">
      <i />
      <i />
      <i />
    </div>
  );
}

function AnswerText({ text }: { text: string }) {
  return (
    <div className="answer-text">
      <Markdown text={text} />
    </div>
  );
}

/**
 * Sources from the database (TDD §9.3): the answer's sources, or with no match
 * the dimmed closest items (FR-29).
 */
function AnswerSources({
  match,
  sourceItemIds,
  closestItemIds,
}: Pick<MessageEntry, 'match' | 'sourceItemIds' | 'closestItemIds'>) {
  return match === 'none' ? (
    <ClosestSources ids={closestItemIds ?? []} />
  ) : (
    <Sources ids={sourceItemIds ?? []} />
  );
}

/** A saved answer: text, then its sources. */
function Answer({ message }: { message: MessageEntry }) {
  if (message.failed) {
    return (
      <p className="answer-failed" role="alert">
        <CircleAlert aria-hidden="true" className="answer-failed-icon" />
        {message.text}
      </p>
    );
  }
  return (
    <div className="answer">
      <AnswerText text={message.text} />
      <AnswerSources {...message} />
    </div>
  );
}

/**
 * The answer as streamed, until the saved message arrives through the database
 * listener (slow right after iOS wakes the app): sources show from the final reply.
 */
function PendingBlock({ pending }: { pending: PendingAnswer }) {
  return (
    <div className="answer" aria-live="polite">
      {pending.text ? <AnswerText text={pending.text} /> : pending.status !== 'error' && <Typing />}
      {pending.status === 'done' && <AnswerSources {...pending} />}
      {pending.status === 'error' && (
        <p className="answer-failed" role="alert">
          <CircleAlert aria-hidden="true" className="answer-failed-icon" />
          {pending.error}
        </p>
      )}
    </div>
  );
}

/**
 * Chat (MASTER §3.6, TDD §10.1 `/chat/:id`): questions right in bubbles, answers
 * left without a bubble, streamed; the follow-up composer pinned at the bottom.
 * Reopened from the Chats tab, it continues the same chat (M8).
 */
export function ChatScreen() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { chat, messages } = useChat(id);
  const pending = usePendingAnswer(id);
  const chatRef = useRef<HTMLDivElement>(null);

  const list = messages.status === 'ready' ? messages.data : [];
  // Once the saved answer is in the list, the streamed copy steps aside — also when the
  // connection dropped (the server still saves it) or the snapshot beats the reply.
  const saved = !!pending && isAnswered(list, pending);
  useEffect(() => {
    if (saved) clearPendingAnswer(id);
  }, [saved, id]);
  const showPending = pending && !saved;

  // Keep the newest part in view while the answer streams.
  const streamed = pending?.text.length ?? 0;
  useEffect(() => {
    if (showPending) scrollChatToEnd();
  }, [showPending, streamed, list.length]);

  const loaded = messages.status === 'ready';
  useOpenAtEnd(chatRef, loaded, id);

  const back = () => void (window.history.length > 1 ? navigate(-1) : navigate('/chats'));

  if (chat.status === 'ready' && chat.data === null && !pending) {
    return (
      <section className="page">
        <p className="empty">This chat no longer exists.</p>
        <Link to="/chats">Back to Chats</Link>
      </section>
    );
  }

  // Before the user message arrives from the database, show the question being asked.
  const waitingForQuestion = showPending && !isQuestionSaved(list, pending);
  // The composer waits until the previous answer is saved (also after a dropped
  // stream: the server keeps going), so two calls never overlap in one chat.
  const answering = showPending && !pending.stale;
  const exists = chat.status === 'ready' && chat.data !== null;

  return (
    <section className="page chat-page">
      <div className="chat-bar">
        <button type="button" className="chat-back" aria-label="Back" onClick={back}>
          <ArrowLeft aria-hidden="true" className="icon" />
        </button>
      </div>
      <h1 className="visually-hidden">
        {chat.status === 'ready' && chat.data ? chat.data.title : 'Chat'}
      </h1>
      {(messages.status === 'error' || chat.status === 'error') && (
        <p className="empty">Couldn’t load this chat — check your connection.</p>
      )}
      <div className="chat" ref={chatRef}>
        {list.map((m) =>
          m.role === 'user' ? (
            <p key={m.id} className="chat-question">
              {m.text}
            </p>
          ) : (
            <Answer key={m.id} message={m} />
          ),
        )}
        {waitingForQuestion && <p className="chat-question">{pending.question}</p>}
        {showPending && <PendingBlock pending={pending} />}
      </div>
      {loaded && (exists || pending) && (
        <ChatComposer chatId={id} after={list.length} answering={!!answering} />
      )}
    </section>
  );
}

import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, orderBy, query, type Timestamp } from 'firebase/firestore';
import type { Chat, Message } from '@mimmo/shared/types/chat';
import { db } from './firebase';

export type ChatEntry = Chat<Timestamp | null> & { id: string };
export type MessageEntry = Message<Timestamp | null> & { id: string };

export type Live<T> = { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error' };

/** Every chat, newest activity first (Chats tab, TDD §10.1). */
export function useChats(): Live<ChatEntry[]> {
  const [state, setState] = useState<Live<ChatEntry[]>>({ status: 'loading' });
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, 'chats'), orderBy('updatedAt', 'desc')),
        (snap) =>
          setState({
            status: 'ready',
            data: snap.docs.map((d) => ({ id: d.id, ...(d.data() as Chat<Timestamp>) })),
          }),
        () => setState({ status: 'error' }),
      ),
    [],
  );
  return state;
}

/** One chat's card (`null` = gone) and its live messages, oldest first. */
export function useChat(id: string): {
  chat: Live<ChatEntry | null>;
  messages: Live<MessageEntry[]>;
} {
  const [chat, setChat] = useState<Live<ChatEntry | null>>({ status: 'loading' });
  const [messages, setMessages] = useState<Live<MessageEntry[]>>({ status: 'loading' });

  useEffect(
    () =>
      onSnapshot(
        doc(db, 'chats', id),
        (snap) =>
          setChat({
            status: 'ready',
            data: snap.exists() ? { id, ...(snap.data() as Chat<Timestamp>) } : null,
          }),
        () => setChat({ status: 'error' }),
      ),
    [id],
  );

  useEffect(
    () =>
      onSnapshot(
        query(collection(db, 'chats', id, 'messages'), orderBy('createdAt')),
        (snap) =>
          setMessages({
            status: 'ready',
            data: snap.docs.map((d) => ({ id: d.id, ...(d.data() as Message<Timestamp>) })),
          }),
        () => setMessages({ status: 'error' }),
      ),
    [id],
  );

  return { chat, messages };
}

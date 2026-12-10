import { useEffect, useState } from 'react';
import { collection, onSnapshot, type Timestamp } from 'firebase/firestore';
import { db } from './firebase';

/** A topic as the app shows it (TDD §5.4); `lastItemAt` in ms. Topics are read-only (AI-managed). */
export interface Topic {
  id: string;
  name: string;
  parentId: string | null;
  lastItemAt: number;
}

export type TopicsState = { status: 'loading' } | { status: 'ready'; topics: Topic[] } | { status: 'error' };

/** Live list of all topics (a personal library has few). */
export function useTopics(): TopicsState {
  const [state, setState] = useState<TopicsState>({ status: 'loading' });
  useEffect(
    () =>
      onSnapshot(
        collection(db, 'topics'),
        (snap) =>
          setState({
            status: 'ready',
            topics: snap.docs.map((d) => {
              const t = d.data({ serverTimestamps: 'estimate' }) as {
                name: string;
                parentId?: string | null;
                lastItemAt?: Timestamp | null;
              };
              return {
                id: d.id,
                name: t.name,
                parentId: t.parentId ?? null,
                lastItemAt: t.lastItemAt?.toMillis() ?? 0,
              };
            }),
          }),
        () => setState({ status: 'error' }),
      ),
    [],
  );
  return state;
}

/** "Topic / Subtopic" for a chip (MASTER §3.3 naming). */
export function topicLabel(topic: Topic, all: Topic[]): string {
  const parent = topic.parentId ? all.find((t) => t.id === topic.parentId) : undefined;
  return parent ? `${parent.name} / ${topic.name}` : topic.name;
}

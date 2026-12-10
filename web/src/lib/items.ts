import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query, type Timestamp } from 'firebase/firestore';
import type { ItemCard } from '@mimmo/shared/types/item';
import { db } from './firebase';

export type Item = ItemCard<Timestamp | null> & { id: string };

export type ItemsState = { status: 'loading' } | { status: 'ready'; items: Item[] } | { status: 'error' };

/** Live list of item cards, newest first (all of them when `max` is omitted). */
export function useItems(max?: number): ItemsState {
  const [state, setState] = useState<ItemsState>({ status: 'loading' });

  useEffect(() => {
    const base = query(collection(db, 'items'), orderBy('createdAt', 'desc'));
    const q = max ? query(base, limit(max)) : base;
    return onSnapshot(
      q,
      (snap) => setState({ status: 'ready', items: snap.docs.map((d) => ({ id: d.id, ...(d.data() as ItemCard<Timestamp>) })) }),
      () => setState({ status: 'error' }),
    );
  }, [max]);

  return state;
}

/** What a row shows as its title until the AI (M4) gives the item one. */
export function displayTitle(item: Item): string {
  if (item.title) return item.title;
  if (item.preview) return item.preview.split('\n')[0]!;
  if (item.files[0]) return item.files[0].name;
  if (item.normalizedUrl) return item.normalizedUrl.replace(/^https?:\/\//, '');
  return 'Untitled';
}

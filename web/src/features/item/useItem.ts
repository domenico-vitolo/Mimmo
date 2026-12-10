import { useEffect, useState } from 'react';
import { doc, onSnapshot, type Timestamp } from 'firebase/firestore';
import type { ItemCard, ItemContent } from '@mimmo/shared/types/item';
import { db } from '../../lib/firebase';
import type { Item } from '../../lib/items';

/** Live card and full text of one item (TDD §10.1); `missing` once it's gone. */
export function useItem(id: string): {
  item: Item | null | 'missing';
  content: ItemContent | null;
} {
  const [item, setItem] = useState<Item | null | 'missing'>(null);
  const [content, setContent] = useState<ItemContent | null>(null);

  useEffect(
    () =>
      onSnapshot(
        doc(db, 'items', id),
        (snap) =>
          setItem(snap.exists() ? { id, ...(snap.data() as ItemCard<Timestamp>) } : 'missing'),
        () => setItem('missing'),
      ),
    [id],
  );

  // Live too: an edit or added content shows as soon as it's saved.
  useEffect(
    () =>
      onSnapshot(
        doc(db, 'items', id, 'content', 'main'),
        (snap) => setContent((snap.data() as ItemContent | undefined) ?? {}),
        () => setContent({}),
      ),
    [id],
  );

  return { item, content };
}

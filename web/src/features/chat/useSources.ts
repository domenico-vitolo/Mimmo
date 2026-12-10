import { useEffect, useState } from 'react';
import {
  doc,
  getDoc,
  getDocFromCache,
  type DocumentReference,
  type Timestamp,
} from 'firebase/firestore';
import type { ItemCard, ItemContent } from '@mimmo/shared/types/item';
import { db } from '../../lib/firebase';
import type { Item } from '../../lib/items';

/**
 * The device's copy first (Home/Library already hold most cards), the server only
 * when it isn't there — a server read can wait while iOS reconnects (M7 owner check).
 */
async function readDoc(ref: DocumentReference) {
  try {
    const cached = await getDocFromCache(ref);
    if (cached.exists()) return cached;
  } catch {
    // not in the cache
  }
  return getDoc(ref);
}

/**
 * A source as shown under an answer: the card, plus the full text for notes.
 * `missing` = the item was deleted (D14); `error` = it couldn't be read (offline).
 */
export type SourceEntry = { item: Item; content?: ItemContent } | 'missing' | 'error';

/**
 * Sources come from the database, never from the model (TDD §9.3): each id's card,
 * and for notes `content/main` so the note is quoted word for word (FR-27).
 */
export function useSources(ids: string[]): Map<string, SourceEntry> | null {
  const key = ids.join(',');
  const [state, setState] = useState<{ key: string; data: Map<string, SourceEntry> } | null>(null);

  useEffect(() => {
    let live = true;
    const wanted = key ? key.split(',') : [];
    void Promise.all(
      wanted.map(async (id): Promise<[string, SourceEntry]> => {
        try {
          const snap = await readDoc(doc(db, 'items', id));
          if (!snap.exists()) return [id, 'missing'];
          const item = { id, ...(snap.data() as ItemCard<Timestamp>) };
          if (item.type !== 'note') return [id, { item }];
          const content = await readDoc(doc(db, 'items', id, 'content', 'main'));
          return [id, { item, content: (content.data() as ItemContent | undefined) ?? {} }];
        } catch {
          return [id, 'error'];
        }
      }),
    ).then((entries) => {
      if (live) setState({ key, data: new Map(entries) });
    });
    return () => {
      live = false;
    };
  }, [key]);

  return state?.key === key ? state.data : null;
}

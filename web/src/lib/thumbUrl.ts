import { useEffect, useState } from 'react';
import { getDownloadURL, ref } from 'firebase/storage';
import { storage } from './firebase';

/** Download links already looked up this session, by Storage path. */
const cache = new Map<string, Promise<string>>();

/** A thumbnail is a web link (YouTube's i.ytimg.com) or a Storage path (TDD §5.1). */
export const isWebLink = (thumb: string) => /^https:\/\//.test(thumb);

/** Drops a looked-up link that stopped working (the thumbnail was rewritten). */
export function forgetThumb(thumb: string | undefined): void {
  if (thumb) cache.delete(thumb);
}

/** The image address for an item's `thumb`; null while loading or if it can't be shown. */
export function useThumbUrl(thumb: string | undefined): string | null {
  const direct = thumb && isWebLink(thumb) ? thumb : null;
  const [resolved, setResolved] = useState<{ path: string; url: string | null } | null>(null);

  useEffect(() => {
    if (!thumb || isWebLink(thumb)) return;
    let live = true;
    let lookup = cache.get(thumb);
    if (!lookup) {
      lookup = getDownloadURL(ref(storage, thumb));
      cache.set(thumb, lookup);
      lookup.catch(() => cache.delete(thumb)); // try again next time
    }
    lookup.then(
      (url) => live && setResolved({ path: thumb, url }),
      () => live && setResolved({ path: thumb, url: null }),
    );
    return () => {
      live = false;
    };
  }, [thumb]);

  if (direct) return direct;
  return resolved && resolved.path === thumb ? resolved.url : null;
}

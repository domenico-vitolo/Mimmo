import { useEffect } from 'react';
import { disableNetwork, enableNetwork } from 'firebase/firestore';
import { db } from './firebase';

/** Hidden at least this long → reconnect on return (shorter hides keep their connection). */
const WAKE_AFTER_MS = 3_000;

/**
 * iOS cuts the Firestore connection while the app is in the background, and the SDK
 * then retries with a growing wait (up to ~1 min) — live lists and source cards
 * lagged that long after coming back (M7 owner check). Restarting the network on
 * return reconnects at once (closing the streams resets their back-off).
 */
export function useFirestoreWake(): void {
  useEffect(() => {
    let hiddenAt: number | null = null;
    const onChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt !== null && Date.now() - hiddenAt >= WAKE_AFTER_MS) {
        void disableNetwork(db)
          .then(() => enableNetwork(db))
          .catch(() => undefined);
      }
      hiddenAt = null;
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);
}

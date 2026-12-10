import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
} from 'firebase/auth';
import { connectFirestoreEmulator, initializeFirestore, memoryLocalCache } from 'firebase/firestore';
import { connectStorageEmulator, getStorage } from 'firebase/storage';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';
import { config } from '@mimmo/shared/config';
import { firebaseConfig, useEmulators } from './firebaseConfig';

export const app = initializeApp(firebaseConfig);

/** Stays signed in until manual sign-out (TDD D15): IndexedDB first. */
export const auth = initializeAuth(app, {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence],
  popupRedirectResolver: browserPopupRedirectResolver,
});

/**
 * Memory cache, not IndexedDB (deviation from TDD §10, M7 owner check): on the
 * iPhone home-screen app, live updates (new chats, saved answers, source cards)
 * arrived minutes late while the server had them within 2 s. With a persistent
 * cache every update is written to IndexedDB before it reaches the screen, and
 * iOS IndexedDB stalls after the app has been in the background. The app is
 * online-only (FR-5), so the device copy bought little.
 */
export const db = initializeFirestore(app, { localCache: memoryLocalCache() });

export const storage = getStorage(app);
// Fail a save within ~20 s when the connection drops, instead of retrying for 10 min.
storage.maxUploadRetryTime = 20_000;
storage.maxOperationRetryTime = 20_000;
export const functions = getFunctions(app, config.region);

if (useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
}

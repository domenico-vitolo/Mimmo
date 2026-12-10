import type { FirebaseOptions } from 'firebase/app';

/** True when running against the local Firebase Emulator Suite (vite --mode emulator). */
export const useEmulators = import.meta.env.MODE === 'emulator';

/**
 * The live project's web config, read from web/.env.production (kept out of git;
 * template in web/.env.example). Public by design: it grants nothing without the
 * security rules (TDD §12). authDomain is the Hosting domain (TDD §10.2).
 */
const env = import.meta.env;
const live: FirebaseOptions = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

/** Emulator config: a demo project id never touches real Google services. */
const emulator: FirebaseOptions = {
  apiKey: 'demo-key',
  authDomain: 'demo-mimmo.firebaseapp.com',
  projectId: 'demo-mimmo',
  storageBucket: 'demo-mimmo.appspot.com',
  appId: 'demo-app',
};

export const firebaseConfig = useEmulators ? emulator : live;

import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

// One Admin SDK app per instance. On Cloud Functions the project and bucket
// come from FIREBASE_CONFIG; tests set the same variable for the emulators.
export const app = getApps()[0] ?? initializeApp();

export const db = getFirestore(app);
export const bucket = () => getStorage(app).bucket();

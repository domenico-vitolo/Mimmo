import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, deleteDoc, collection, getDocs } from 'firebase/firestore';
import { OTHER, OWNER, startRulesEnv } from './rulesEnv';

let env: RulesTestEnvironment;

const READABLE = [
  'items/i1',
  'items/i1/content/main',
  'topics/t1',
  'chats/c1',
  'chats/c1/messages/m1',
];
const SERVER_ONLY = ['itemIndex/i1', 'dedupe/d1', 'tidyLog/r1', 'somethingElse/x'];

beforeAll(async () => {
  env = await startRulesEnv('demo-mimmo-rules-fs');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    for (const path of [...READABLE, ...SERVER_ONLY]) {
      await setDoc(doc(ctx.firestore(), path), { seeded: true });
    }
  });
});

describe('Firestore rules: owner', () => {
  it('can read every owner collection', async () => {
    const db = env.authenticatedContext(OWNER).firestore();
    for (const path of READABLE) await assertSucceeds(getDoc(doc(db, path)));
    await assertSucceeds(getDocs(collection(db, 'items')));
  });

  it('cannot read server-only collections', async () => {
    const db = env.authenticatedContext(OWNER).firestore();
    for (const path of SERVER_ONLY) await assertFails(getDoc(doc(db, path)));
  });

  it('cannot write anything from the client', async () => {
    const db = env.authenticatedContext(OWNER).firestore();
    for (const path of [...READABLE, ...SERVER_ONLY, 'items/new']) {
      await assertFails(setDoc(doc(db, path), { hacked: true }));
      await assertFails(deleteDoc(doc(db, path)));
    }
  });
});

describe.each([
  ['anonymous visitor', () => env.unauthenticatedContext().firestore()],
  ['another Google account', () => env.authenticatedContext(OTHER).firestore()],
])('Firestore rules: %s', (_label, dbOf) => {
  it('is denied everywhere', async () => {
    const db = dbOf();
    for (const path of [...READABLE, ...SERVER_ONLY]) {
      await assertFails(getDoc(doc(db, path)));
      await assertFails(setDoc(doc(db, path), { hacked: true }));
    }
    await assertFails(getDocs(collection(db, 'items')));
  });
});

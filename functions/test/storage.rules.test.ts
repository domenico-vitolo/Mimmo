import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { ref, uploadBytes, getBytes, deleteObject } from 'firebase/storage';
import { OTHER, OWNER, startRulesEnv } from './rulesEnv';

let env: RulesTestEnvironment;
const small = new Uint8Array([1, 2, 3]);
const pdf = { contentType: 'application/pdf' };
const jpeg = { contentType: 'image/jpeg' };

beforeAll(async () => {
  env = await startRulesEnv('demo-mimmo-rules-st');
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await uploadBytes(ref(ctx.storage(), 'items/i1/f1.jpg'), small, jpeg);
    await uploadBytes(ref(ctx.storage(), `uploads/${OWNER}/u1/a.pdf`), small, pdf);
  });
});

describe('Storage rules: owner', () => {
  it('can read kept item files', async () => {
    const st = env.authenticatedContext(OWNER).storage();
    await assertSucceeds(getBytes(ref(st, 'items/i1/f1.jpg')));
  });

  it('can upload PDFs and images to their own uploads folder', async () => {
    const st = env.authenticatedContext(OWNER).storage();
    await assertSucceeds(uploadBytes(ref(st, `uploads/${OWNER}/u2/doc.pdf`), small, pdf));
    await assertSucceeds(uploadBytes(ref(st, `uploads/${OWNER}/u2/pic.jpg`), small, jpeg));
  });

  it('cannot upload other file types, files over 25 MB, or elsewhere', async () => {
    const st = env.authenticatedContext(OWNER).storage();
    await assertFails(
      uploadBytes(ref(st, `uploads/${OWNER}/u3/v.mp4`), small, { contentType: 'video/mp4' }),
    );
    for (const contentType of ['image/svg+xml', 'image/gif', 'text/plain']) {
      await assertFails(uploadBytes(ref(st, `uploads/${OWNER}/u3/x`), small, { contentType }));
    }
    await assertSucceeds(
      uploadBytes(ref(st, `uploads/${OWNER}/u3/p.heic`), small, { contentType: 'image/heic' }),
    );
    const big = new Uint8Array(25 * 1024 * 1024 + 1);
    await assertFails(uploadBytes(ref(st, `uploads/${OWNER}/u3/big.pdf`), big, pdf));
    await assertFails(uploadBytes(ref(st, `uploads/${OTHER}/u3/a.pdf`), small, pdf));
    await assertFails(uploadBytes(ref(st, 'items/i1/new.jpg'), small, jpeg));
    await assertFails(uploadBytes(ref(st, 'elsewhere/a.pdf'), small, pdf));
  });

  it('cannot read or delete uploads, or delete kept files', async () => {
    const st = env.authenticatedContext(OWNER).storage();
    await assertFails(getBytes(ref(st, `uploads/${OWNER}/u1/a.pdf`)));
    await assertFails(deleteObject(ref(st, `uploads/${OWNER}/u1/a.pdf`)));
    await assertFails(deleteObject(ref(st, 'items/i1/f1.jpg')));
  });
});

describe.each([
  ['anonymous visitor', () => env.unauthenticatedContext().storage()],
  ['another Google account', () => env.authenticatedContext(OTHER).storage()],
])('Storage rules: %s', (_label, stOf) => {
  it('is denied everywhere', async () => {
    const st = stOf();
    await assertFails(getBytes(ref(st, 'items/i1/f1.jpg')));
    await assertFails(uploadBytes(ref(st, `uploads/${OWNER}/u4/a.pdf`), small, pdf));
    await assertFails(uploadBytes(ref(st, `uploads/${OTHER}/u4/a.pdf`), small, pdf));
    await assertFails(uploadBytes(ref(st, 'items/i1/x.jpg'), small, jpeg));
  });
});

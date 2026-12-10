// Writes /firestore.rules and /storage.rules from the templates in rules/,
// with the owner uid filled in (TDD §12: OWNER_UID is written into the rules
// at deploy). Source of the uid: OWNER_UID in functions/.env, or
// functions/.env.local when run with --local (emulators).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { readOwnerUid } from './owner-uid.mjs';

const local = process.argv.includes('--local');
const uid = readOwnerUid({ local });

if (!uid) {
  console.error(
    `OWNER_UID is not set in functions/${local ? '.env.local' : '.env'}. ` +
      'Sign in once on the live app, then copy your uid there (see docs/PROGRESS.md).',
  );
  process.exit(1);
}
if (!/^[A-Za-z0-9_-]{6,128}$/.test(uid)) {
  console.error(`OWNER_UID looks wrong: "${uid}"`);
  process.exit(1);
}

for (const name of ['firestore.rules', 'storage.rules']) {
  const template = new URL(`../rules/${name}`, import.meta.url);
  if (!existsSync(template)) throw new Error(`Missing template rules/${name}`);
  const out = readFileSync(template, 'utf8').replaceAll('__OWNER_UID__', uid);
  writeFileSync(new URL(`../${name}`, import.meta.url), out);
}
console.log(`Rules written for owner ${uid.slice(0, 4)}… (${local ? 'local' : 'deploy'})`);

// Adds two fake Google accounts to the Auth emulator for manual testing:
// the owner (uid from functions/.env.local) and a stranger.
// Run while `npm run emulators` is up: node scripts/seed-emulator.mjs
import { readOwnerUid } from './owner-uid.mjs';

const ownerUid = readOwnerUid({ local: true });
const url =
  'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-mimmo/accounts:batchCreate';

const user = (localId, email, displayName) => ({
  localId,
  email,
  displayName,
  emailVerified: true,
  providerUserInfo: [{ providerId: 'google.com', rawId: `${localId}-google`, email, displayName }],
});

const res = await fetch(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
  body: JSON.stringify({
    users: [
      user(ownerUid, 'owner@example.com', 'Mimmo Owner'),
      user('stranger-dev-uid', 'stranger@example.com', 'Stranger'),
    ],
  }),
});
console.log(res.ok ? 'Seeded owner + stranger accounts' : `Seed failed: ${await res.text()}`);

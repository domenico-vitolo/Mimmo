/**
 * Runs the weekly topic tidy-up now (M9), the same code `tidyTopics` runs on Sundays,
 * and prints what it changed (also written to `tidyLog`).
 *
 *   node functions/scripts/run-smoke.mjs tidy
 *
 * Where it runs is up to the Admin SDK's environment:
 * - Emulators: set FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 (and GCLOUD_PROJECT=demo-mimmo).
 *   Without GEMINI_API_KEY the fake Gemini answers (it proposes no changes; counts are still fixed).
 * - Live: Google Application Default Credentials for the project plus GEMINI_API_KEY.
 *   Without those set up, use Google Cloud Console → Cloud Scheduler →
 *   `firebase-schedule-tidyTopics-europe-west1` → Force run (runs the deployed function).
 */
import { realGemini } from '../src/lib/gemini';
import { fakeGemini } from '../src/lib/geminiFake';
import { runTidy } from '../src/tidy/runTidy';

const key = process.env.GEMINI_API_KEY;
if (!process.env.FIRESTORE_EMULATOR_HOST && !key) {
  console.error('Live runs need GEMINI_API_KEY (and Application Default Credentials).');
  process.exit(1);
}
console.log(
  `Tidy-up on ${process.env.FIRESTORE_EMULATOR_HOST ? `emulator ${process.env.FIRESTORE_EMULATOR_HOST}` : 'LIVE Firestore'}, ${key ? 'real' : 'fake'} Gemini`,
);
const report = await runTidy({ gemini: key ? realGemini(key) : fakeGemini() });
console.log(`\nRun ${report.runId}: ${report.status}${report.error ? ` (${report.error})` : ''}`);
for (const a of report.applied) console.log(`  ✓ ${a.summary} — ${a.reason}`);
for (const r of report.rejected) console.log(`  ✗ ${r.summary}: ${r.why}`);
console.log(
  `\nItems moved ${report.itemsMoved} · topics created ${report.topicsCreated} · deleted ${report.topicsDeleted}`,
);
process.exit(report.status === 'failed' ? 1 : 0);

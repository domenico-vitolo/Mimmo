// Bundles smoke-live.ts — or recall-smoke.ts with `recall` as first argument, or
// force-tidy.ts with `tidy` — (shared/ inlined) into a temp file and runs it.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const modes = { recall: './recall-smoke.ts', tidy: './force-tidy.ts' };
const mode = modes[process.argv[2]];
if (mode) process.argv.splice(2, 1);
const entry = mode ?? './smoke-live.ts';

// Inside the repo so the bundle finds node_modules.
const out = fileURLToPath(new URL('../../node_modules/.cache/mimmo-smoke.mjs', import.meta.url));
await build({
  entryPoints: [fileURLToPath(new URL(entry, import.meta.url))],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: out,
  tsconfig: fileURLToPath(new URL('../tsconfig.json', import.meta.url)),
  packages: 'external',
  alias: { '@mimmo/shared': fileURLToPath(new URL('../../shared/src', import.meta.url)) },
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
  logLevel: 'warning',
  absWorkingDir: fileURLToPath(new URL('..', import.meta.url)),
});
import { pathToFileURL } from 'node:url';
await import(pathToFileURL(out).href);

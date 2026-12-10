// Design-system checks (implementation plan §5):
//  1. web/src/styles/tokens.css is identical to docs/design-system/mimmo/tokens.css
//  2. no raw colour values in web/src outside styles/
//  3. warns about files over 300 lines
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let failed = false;

const norm = (s) => s.replace(/\r\n/g, '\n');
const tokensDoc = norm(readFileSync(join(root, 'docs/design-system/mimmo/tokens.css'), 'utf8'));
const tokensWeb = norm(readFileSync(join(root, 'web/src/styles/tokens.css'), 'utf8'));
if (tokensDoc !== tokensWeb) {
  console.error('✖ web/src/styles/tokens.css differs from docs/design-system/mimmo/tokens.css');
  failed = true;
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name === 'lib' || name.startsWith('.'))
      continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const RAW_COLOUR = /#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(/;
const stylesDir = join(root, 'web/src/styles') + sep;
for (const file of walk(join(root, 'web/src'))) {
  if (file.startsWith(stylesDir) || !/\.(tsx?|css)$/.test(file)) continue;
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (RAW_COLOUR.test(line)) {
        console.error(`✖ raw colour in ${relative(root, file)}:${i + 1}: ${line.trim()}`);
        failed = true;
      }
    });
}

const SOURCE = /\.(tsx?|mjs|js|css)$/;
for (const ws of ['shared', 'functions', 'web', 'scripts']) {
  for (const file of walk(join(root, ws))) {
    if (!SOURCE.test(file)) continue;
    const lines = readFileSync(file, 'utf8').split('\n').length;
    if (lines > 300) console.warn(`⚠ ${relative(root, file)} has ${lines} lines (soft cap 300)`);
  }
}

if (failed) process.exit(1);
console.log('✔ design checks passed');

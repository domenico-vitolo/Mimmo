// Reads OWNER_UID from functions/.env (and functions/.env.local when local).
// The single place the owner uid is stored; used by rules and the web build.
import { readFileSync, existsSync } from 'node:fs';

function readVar(file, name) {
  const url = new URL(`../functions/${file}`, import.meta.url);
  if (!existsSync(url)) return undefined;
  for (const line of readFileSync(url, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && m[1] === name) return m[2].replace(/^["']|["']$/g, '');
  }
  return undefined;
}

export function readOwnerUid({ local = false } = {}) {
  const fromLocal = local ? readVar('.env.local', 'OWNER_UID') : undefined;
  return fromLocal || readVar('.env', 'OWNER_UID') || '';
}

import { createHash } from 'node:crypto';

export const sha256 = (s: string | Buffer): string => createHash('sha256').update(s).digest('hex');

/** Key for a link (TDD §6.5). */
export const urlKey = (normalizedUrl: string): string => `url:${normalizedUrl}`;

/** Key for a set of files: SHA-256 of the sorted file hashes (TDD §6.5). */
export const fileKey = (fileHashes: string[]): string =>
  `file:${sha256([...fileHashes].sort().join(''))}`;

/** `dedupe/{id}` document id for a key. */
export const dedupeDocId = (key: string): string => sha256(key);

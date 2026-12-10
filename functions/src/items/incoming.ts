import { config } from '@mimmo/shared/config';
import { CaptureError } from './captureError';
import { sha256 } from './dedupeKey';
import { acceptFile, type InspectedFile } from './uploads';

/** A file sent inside the Shortcut's request (TDD §6.1). */
export interface IncomingFile {
  name: string;
  mime: string;
  data: Buffer;
}

/** Checks size and type of each file (TDD §6.2) and hashes it for the duplicate check. */
export function inspectIncoming(files: IncomingFile[]): InspectedFile[] {
  if (files.length > config.maxFilesPerItem) {
    throw new CaptureError(`Attach at most ${config.maxFilesPerItem} files at a time`);
  }
  return files.map(({ name, mime: reported, data }) => {
    const { mime, kind } = acceptFile(name, reported, data.length);
    return { name, mime, kind, size: data.length, sha256: sha256(data), data };
  });
}

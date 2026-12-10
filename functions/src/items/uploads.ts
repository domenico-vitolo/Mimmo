import { createHash } from 'node:crypto';
import { config } from '@mimmo/shared/config';
import {
  FILE_TOO_LARGE,
  FILE_TYPE_NOT_ACCEPTED,
  fileKind,
  mimeOf,
} from '@mimmo/shared/detect/files';
import type { ItemFile } from '@mimmo/shared/types/item';
import { bucket } from '../lib/admin';
import { CaptureError } from './captureError';

/**
 * A file checked and hashed, not yet stored in the item: a web upload already in
 * Storage, or a file sent inside the Shortcut's request (TDD §6.1).
 */
export type InspectedFile = Omit<ItemFile, 'path'> &
  ({ uploadPath: string; data?: never } | { data: Buffer; uploadPath?: never });

const EXT: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/webp': 'webp',
};

/** Only the owner's own uploads folder, one level deep: uploads/{uid}/{uploadId}/{name}. */
function checkPath(uid: string, path: string): string {
  const prefix = `uploads/${uid}/`;
  const rest = path.startsWith(prefix) ? path.slice(prefix.length) : '';
  const [uploadId, name, extra] = rest.split('/');
  if (
    !uploadId ||
    !/^[\w-]{1,64}$/.test(uploadId) ||
    !name ||
    name === '..' ||
    extra !== undefined
  ) {
    throw new CaptureError('That upload could not be found — try again');
  }
  return name;
}

async function hashFile(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of bucket().file(path).createReadStream()) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

/** Checks size and type of each upload (TDD §6.2) and hashes it for the duplicate check. */
export async function inspectUploads(uid: string, paths: string[]): Promise<InspectedFile[]> {
  if (paths.length > config.maxFilesPerItem) {
    throw new CaptureError(`Attach at most ${config.maxFilesPerItem} files at a time`);
  }
  return Promise.all(
    paths.map(async (uploadPath) => {
      const name = checkPath(uid, uploadPath);
      const [exists] = await bucket().file(uploadPath).exists();
      if (!exists) throw new CaptureError('That upload could not be found — try again');
      const [meta] = await bucket().file(uploadPath).getMetadata();
      const size = Number(meta.size ?? 0);
      const { mime, kind } = acceptFile(name, meta.contentType ?? '', size);
      return { uploadPath, name, mime, kind, size, sha256: await hashFile(uploadPath) };
    }),
  );
}

/** Checks one file's size and type (TDD §6.2); returns its accepted MIME type and kind. */
export function acceptFile(name: string, reportedMime: string, size: number) {
  if (size > config.maxFileBytes) throw new CaptureError(FILE_TOO_LARGE, 413);
  const mime = mimeOf(name, reportedMime);
  const kind = fileKind(mime);
  if (!kind) throw new CaptureError(FILE_TYPE_NOT_ACCEPTED, 415);
  return { mime, kind };
}

/** Stores checked files as items/{itemId}/{fileId}.{ext} (TDD §5.8), skipping repeats. */
export async function copyIntoItem(
  itemId: string,
  files: InspectedFile[],
  skipHashes: string[] = [],
): Promise<ItemFile[]> {
  const unique = files.filter(
    (f, i) => !skipHashes.includes(f.sha256) && files.findIndex((g) => g.sha256 === f.sha256) === i,
  );
  return Promise.all(
    unique.map(async ({ uploadPath, data, ...file }) => {
      const path = `items/${itemId}/${file.sha256.slice(0, 16)}.${EXT[file.mime] ?? 'bin'}`;
      const target = bucket().file(path);
      if (data) await target.save(data, { contentType: file.mime, resumable: false });
      else await bucket().file(uploadPath).copy(target, { contentType: file.mime });
      return { ...file, path };
    }),
  );
}

/** Web uploads to remove once the save is done. */
export const uploadPathsOf = (files: InspectedFile[]): string[] =>
  files.flatMap((f) => (f.uploadPath ? [f.uploadPath] : []));

/** Best-effort delete; the 1-day lifecycle rule catches anything left behind. */
export async function deleteQuietly(paths: string[]): Promise<void> {
  await Promise.all(
    paths.map((p) =>
      bucket()
        .file(p)
        .delete({ ignoreNotFound: true })
        .catch(() => undefined),
    ),
  );
}

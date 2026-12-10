import { config } from '@mimmo/shared/config';
import {
  FILE_TOO_LARGE,
  FILE_TYPE_NOT_ACCEPTED,
  fileKind,
  mimeOf,
} from '@mimmo/shared/detect/files';
import { captureCall } from '../../lib/api';
import { OFFLINE, upload } from '../capture/saveCapture';

/**
 * Adds text and/or images to an existing item (TDD §6.7, FR-15) through `capture`
 * with `itemId`. Returns an error message, or null when it worked.
 */
export async function addContent(
  uid: string,
  itemId: string,
  text: string,
  files: File[],
): Promise<string | null> {
  if (files.length > config.maxFilesPerItem) {
    return `Attach at most ${config.maxFilesPerItem} files at a time`;
  }
  for (const f of files) {
    if (!fileKind(mimeOf(f.name, f.type))) return FILE_TYPE_NOT_ACCEPTED;
    if (f.size > config.maxFileBytes) return FILE_TOO_LARGE;
  }
  if (!navigator.onLine) return OFFLINE;
  try {
    const uploadPaths = await Promise.all(files.map((f) => upload(uid, f)));
    const { data } = await captureCall({ itemId, text, uploadPaths });
    return data.status === 'error' ? data.message : null;
  } catch {
    return navigator.onLine ? 'Couldn’t save — try again.' : OFFLINE;
  }
}

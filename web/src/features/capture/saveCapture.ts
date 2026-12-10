import { ref, uploadBytes } from 'firebase/storage';
import { config } from '@mimmo/shared/config';
import {
  FILE_TOO_LARGE,
  FILE_TYPE_NOT_ACCEPTED,
  fileKind,
  mimeOf,
} from '@mimmo/shared/detect/files';
import { captureCall } from '../../lib/api';
import { storage } from '../../lib/firebase';

export const OFFLINE = 'No connection — try again.';
const FAILED = 'Couldn’t save — try again.';

export type SaveOutcome =
  | { kind: 'saved'; message: string }
  | { kind: 'duplicate'; itemId: string; message: string }
  | { kind: 'error'; message: string; doneFiles?: File[]; textDone?: boolean };

/**
 * Splits attached files into saves the server accepts (TDD §6.4): all photos
 * together as one item, every PDF on its own. Returns an error for files
 * Mimmo can't keep, before anything is uploaded.
 */
export function planSaves(files: File[]): { groups: File[][] } | { error: string } {
  if (files.length > config.maxFilesPerItem) {
    return { error: `Attach at most ${config.maxFilesPerItem} files at a time` };
  }
  const images: File[] = [];
  const pdfs: File[][] = [];
  for (const f of files) {
    const kind = fileKind(mimeOf(f.name, f.type));
    if (!kind) return { error: FILE_TYPE_NOT_ACCEPTED };
    if (f.size > config.maxFileBytes) return { error: FILE_TOO_LARGE };
    if (kind === 'pdf') pdfs.push([f]);
    else images.push(f);
  }
  return { groups: [...(images.length ? [images] : []), ...pdfs] };
}

const safeName = (name: string) => name.replace(/[^\w.\- ]+/g, '_').slice(-100) || 'file';

/** Uploads one file to `uploads/{uid}/…` for `capture` to claim (TDD §5.8). */
export async function upload(uid: string, file: File): Promise<string> {
  const path = `uploads/${uid}/${crypto.randomUUID()}/${safeName(file.name)}`;
  await uploadBytes(ref(storage, path), file, { contentType: mimeOf(file.name, file.type) });
  return path;
}

async function saveOne(uid: string, text: string, files: File[]): Promise<SaveOutcome> {
  const uploadPaths = await Promise.all(files.map((f) => upload(uid, f)));
  const { data } = await captureCall({ text, uploadPaths });
  if (data.status === 'duplicate' && data.itemId) {
    return { kind: 'duplicate', itemId: data.itemId, message: data.message };
  }
  if (data.status === 'saved') return { kind: 'saved', message: data.message };
  return { kind: 'error', message: data.message };
}

/**
 * Uploads files to Storage, then calls `capture` (TDD §3.1 web save). The text
 * goes with the first save. Errors win over duplicates, duplicates over saved.
 * An error also says which files (and whether the text) did get through, so
 * the sheet keeps only what still needs saving.
 */
export async function saveCapture(uid: string, text: string, files: File[]): Promise<SaveOutcome> {
  const plan = planSaves(files);
  if ('error' in plan)
    return { kind: 'error', message: plan.error, doneFiles: [], textDone: false };
  if (!navigator.onLine) return { kind: 'error', message: OFFLINE, doneFiles: [], textDone: false };

  const groups: File[][] = plan.groups.length ? plan.groups : [[]];
  const outcomes = await Promise.all(
    groups.map((g, i) =>
      saveOne(uid, i === 0 ? text : '', g).catch((): SaveOutcome => ({
        kind: 'error',
        message: navigator.onLine ? FAILED : OFFLINE,
      })),
    ),
  );
  const failed = outcomes.findIndex((o) => o.kind === 'error');
  if (failed >= 0) {
    return {
      kind: 'error',
      message: outcomes[failed]!.message,
      doneFiles: groups.filter((_, i) => outcomes[i]!.kind !== 'error').flat(),
      textDone: outcomes[0]!.kind !== 'error',
    };
  }
  return outcomes.find((o) => o.kind === 'duplicate') ?? outcomes[0]!;
}

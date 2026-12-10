import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import type { CaptureRequest, CaptureResponse } from '@mimmo/shared/types/item';
import { requireOwner } from '../lib/owner';
import { CaptureError } from '../items/captureError';
import type { CreateItemDeps } from '../items/createItem';
import { save } from '../items/save';
import { inspectUploads } from '../items/uploads';

function parse(data: unknown): { text: string; uploadPaths: string[]; itemId?: string } {
  const body = (data ?? {}) as CaptureRequest;
  const text = body.text ?? '';
  const uploadPaths = body.uploadPaths ?? [];
  const itemId = body.itemId || undefined;
  if (
    typeof text !== 'string' ||
    !Array.isArray(uploadPaths) ||
    !uploadPaths.every((p) => typeof p === 'string') ||
    (itemId !== undefined && typeof itemId !== 'string')
  ) {
    throw new HttpsError('invalid-argument', 'Something went wrong — try again');
  }
  return { text, uploadPaths, itemId };
}

/** Web entry point (TDD §6.1): owner check → validate → save. */
export async function handleCapture(
  request: Pick<CallableRequest, 'auth' | 'data'>,
  deps?: CreateItemDeps,
): Promise<CaptureResponse> {
  const uid = requireOwner(request);
  const { text, uploadPaths, itemId } = parse(request.data);
  try {
    const files = await inspectUploads(uid, uploadPaths);
    return await save({ text, files, itemId }, deps);
  } catch (err) {
    if (err instanceof CaptureError) return { status: 'error', message: err.message };
    logger.error('capture failed', err);
    throw new HttpsError('internal', 'Couldn’t save — try again');
  }
}

export const capture = onCall({ memory: '512MiB', timeoutSeconds: 120 }, (request) =>
  handleCapture(request),
);

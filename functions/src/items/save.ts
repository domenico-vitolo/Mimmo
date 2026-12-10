import { config } from '@mimmo/shared/config';
import type { CaptureResponse } from '@mimmo/shared/types/item';
import { addContent } from './addContent';
import { CaptureError } from './captureError';
import { createItem, type CreateItemDeps } from './createItem';
import { addPart } from './shareParts';
import type { InspectedFile } from './uploads';

/** Fields of both entry points (TDD §6.1), files already checked. */
export interface SaveInput {
  text: string;
  url?: string;
  files: InspectedFile[];
  itemId?: string;
  partIndex?: number;
  totalParts?: number;
}

const SOMETHING_WRONG = 'Something went wrong — try again';

function checkParts(partIndex: number, totalParts: number): void {
  if (!Number.isInteger(totalParts) || totalParts < 1) throw new CaptureError(SOMETHING_WRONG);
  if (totalParts > config.maxFilesPerItem) {
    throw new CaptureError(`Share at most ${config.maxFilesPerItem} photos at a time`);
  }
  if (!Number.isInteger(partIndex) || partIndex < 0 || partIndex >= totalParts) {
    throw new CaptureError(SOMETHING_WRONG);
  }
}

/**
 * Routes a save (TDD §6.1): a new item, a part of a multi-image share (§6.6),
 * or content added to an existing item (§6.7).
 */
export async function save(input: SaveInput, deps: CreateItemDeps = {}): Promise<CaptureResponse> {
  const { itemId, partIndex = 0, totalParts = 1 } = input;
  checkParts(partIndex, totalParts);
  if (itemId !== undefined && !/^[A-Za-z0-9]{1,64}$/.test(itemId)) {
    throw new CaptureError('That item no longer exists');
  }

  if (totalParts > 1) {
    if (input.files.length !== 1) throw new CaptureError('Send one photo per part');
    if (partIndex === 0) {
      if (itemId) throw new CaptureError(SOMETHING_WRONG);
      return createItem({ ...input, share: { totalParts } }, deps);
    }
    if (!itemId) throw new CaptureError('That share was interrupted — share the photos again');
    return addPart(itemId, partIndex, totalParts, input.files, deps.now ?? (() => new Date()));
  }

  if (itemId)
    return addContent(itemId, [input.url, input.text].filter(Boolean).join('\n'), input.files);
  return createItem(input, deps);
}

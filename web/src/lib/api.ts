import { httpsCallable } from 'firebase/functions';
import type {
  CaptureRequest,
  CaptureResponse,
  DeleteItemRequest,
  DeleteItemResponse,
  RetryItemRequest,
  RetryItemResponse,
  UpdateItemRequest,
  UpdateItemResponse,
} from '@mimmo/shared/types/item';
import type { RecallChunk, RecallRequest, RecallResponse } from '@mimmo/shared/types/chat';
import { functions } from './firebase';

/** `capture` callable (TDD §6.1). */
export const captureCall = httpsCallable<CaptureRequest, CaptureResponse>(functions, 'capture', {
  timeout: 60_000,
});

/** `retryItem` callable (TDD §7.5): a failed item goes back to Processing. */
export const retryItemCall = httpsCallable<RetryItemRequest, RetryItemResponse>(
  functions,
  'retryItem',
);

/** `updateItem` callable (TDD §7.6): title, or content (re-processes). */
export const updateItemCall = httpsCallable<UpdateItemRequest, UpdateItemResponse>(
  functions,
  'updateItem',
);

/** `deleteItem` callable (TDD §7.6, D14): permanent delete. */
export const deleteItemCall = httpsCallable<DeleteItemRequest, DeleteItemResponse>(
  functions,
  'deleteItem',
  { timeout: 120_000 },
);

/** `recall` streaming callable (TDD §9): first chunk = chat id, then answer text. */
export const recallCall = httpsCallable<RecallRequest, RecallResponse, RecallChunk>(
  functions,
  'recall',
  { timeout: 200_000 }, // above the function's 180 s
);

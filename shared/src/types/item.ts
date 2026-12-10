/** Item data model (TDD §5.1, §5.2). Timestamps are typed per side (admin vs web SDK). */

export const ITEM_TYPES = [
  'note',
  'instagram_reel',
  'instagram_post',
  'tiktok',
  'youtube',
  'pdf',
  'image',
  'link',
] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

export type ItemStatus = 'processing' | 'ready' | 'queued' | 'needs_content' | 'failed';

export type ProcReason = 'new' | 'edit' | 'retry' | 'content_added';

export interface ItemFile {
  path: string;
  kind: 'image' | 'pdf';
  mime: string;
  size: number;
  sha256: string;
  /** Original file name, shown until the AI gives the item a title (M2 addition). */
  name: string;
  width?: number;
  height?: number;
  pages?: number;
}

export interface Entity {
  kind: 'place' | 'book' | 'paper' | 'product' | 'person' | 'other';
  name: string;
  details?: string;
}

export interface ItemProc {
  attempts: number;
  lastError: string | null;
  nextAttemptAt: unknown | null;
  reason: ProcReason;
  totalParts?: number;
  receivedParts?: number;
  /** Part numbers already received, so a resent part isn't counted twice (M3 addition). */
  receivedIdx?: number[];
  /** Id of the current processing run; a task whose id differs is out of date (M4). */
  runId?: string;
  /** Times `retryQueued` restarted a run that lost its task; too many → `failed` (M4). */
  stalls?: number;
}

/** `items/{itemId}` — `T` is the timestamp type of the SDK reading it. */
export interface ItemCard<T = unknown> {
  type: ItemType;
  status: ItemStatus;
  createdAt: T;
  updatedAt: T;
  sourceUrl?: string;
  normalizedUrl?: string;
  title?: string;
  titleSetByOwner: boolean;
  summary?: string;
  language?: string;
  entities: Entity[];
  topicIds: string[];
  files: ItemFile[];
  thumb?: string;
  preview?: string;
  proc: ItemProc;
}

/** `items/{itemId}/content/main`. */
export interface ItemContent {
  noteText?: string;
  ownerText?: string;
  extractedText?: string;
  /** The owner corrected `extractedText`: re-processing uses it as is (M6, like `titleSetByOwner`). */
  extractedTextSetByOwner?: boolean;
}

/** Request of the `capture` callable (TDD §6.1). `itemId` adds content to an item (§6.7). */
export interface CaptureRequest {
  text?: string;
  uploadPaths?: string[];
  itemId?: string;
}

/** Reply of both entry points; `message` is shown as-is (TDD §6.1). */
export interface CaptureResponse {
  status: 'saved' | 'duplicate' | 'error';
  itemId?: string;
  message: string;
  /** ISO date of the original save, for duplicates. */
  savedAt?: string;
}

/** Request and reply of the `retryItem` callable (TDD §7.5). */
export interface RetryItemRequest {
  itemId: string;
}
export interface RetryItemResponse {
  status: 'ok' | 'error';
  message?: string;
}

/** Request and reply of the `updateItem` callable (TDD §7.6). Omitted fields stay as they are. */
export interface UpdateItemRequest {
  itemId: string;
  title?: string;
  noteText?: string;
  ownerText?: string;
  extractedText?: string;
}
export interface UpdateItemResponse {
  status: 'ok' | 'error';
  /** True when the change sent the item back to the AI. */
  reprocessing?: boolean;
  message?: string;
}

/** Request and reply of the `deleteItem` callable (TDD §7.6, D14). */
export interface DeleteItemRequest {
  itemId: string;
}
export interface DeleteItemResponse {
  status: 'ok' | 'error';
  message?: string;
}

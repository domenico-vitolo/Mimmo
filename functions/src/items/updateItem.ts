import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { config } from '@mimmo/shared/config';
import type {
  ItemCard,
  ItemContent,
  UpdateItemRequest,
  UpdateItemResponse,
} from '@mimmo/shared/types/item';
import { db } from '../lib/admin';
import { requireOwner } from '../lib/owner';
import { enqueueProcessing, newRunId } from '../processing/enqueue';
import { CaptureError } from './captureError';
import { TEXT_IS_CONTENT } from './createItem';
import { isReceivingParts } from './shareParts';

const ITEM_GONE = 'That item no longer exists';
type TextField = 'noteText' | 'ownerText' | 'extractedText';
const TEXT_FIELDS: TextField[] = ['noteText', 'ownerText', 'extractedText'];

export type ItemEdit = Omit<UpdateItemRequest, 'itemId'>;

/**
 * Edits an item (TDD §7.6, D11). A new title sets `titleSetByOwner` and doesn't
 * re-process. A change to the note, the owner's text or the extracted text starts a
 * new run (`reason = edit`, new `runId`): the item keeps its old data and topics
 * while it re-processes (§7.5).
 */
export async function updateItem(itemId: string, edit: ItemEdit): Promise<UpdateItemResponse> {
  const itemRef = db.collection('items').doc(itemId);
  const contentRef = itemRef.collection('content').doc('main');
  const runId = newRunId();

  const reprocessing = await db.runTransaction(async (tx) => {
    const [cardSnap, contentSnap] = await Promise.all([tx.get(itemRef), tx.get(contentRef)]);
    const card = cardSnap.data() as ItemCard | undefined;
    if (!card) throw new CaptureError(ITEM_GONE);
    if (isReceivingParts(card)) throw new CaptureError('Wait until all the photos have arrived');
    const content = (contentSnap.data() ?? {}) as ItemContent;

    const cardUpdate: Record<string, unknown> = {};
    const title = edit.title?.trim();
    if (title === '') throw new CaptureError('The title can’t be empty');
    if (title !== undefined && title !== card.title) {
      cardUpdate.title = title;
      cardUpdate.titleSetByOwner = true;
    }

    // Reels and TikToks: the owner's text IS the extracted text (FR-13), one field.
    const wanted: Partial<Record<TextField, string>> = { ...edit };
    delete (wanted as ItemEdit).title;
    if (TEXT_IS_CONTENT.has(card.type)) {
      const text = wanted.ownerText ?? wanted.extractedText;
      delete wanted.extractedText;
      if (text !== undefined) wanted.ownerText = text;
    }
    if (card.type !== 'note') delete wanted.noteText;

    const contentUpdate: Record<string, unknown> = {};
    for (const field of TEXT_FIELDS) {
      const next = wanted[field];
      if (next === undefined || next === (content[field] ?? '')) continue;
      contentUpdate[field] = next.trim() ? next : FieldValue.delete();
      if (field === 'extractedText') contentUpdate.extractedTextSetByOwner = !!next.trim();
    }
    if (TEXT_IS_CONTENT.has(card.type) && 'ownerText' in contentUpdate) {
      contentUpdate.extractedText = contentUpdate.ownerText;
    }
    if ('noteText' in contentUpdate) {
      const note = wanted.noteText!.trim();
      if (!note) throw new CaptureError('A note can’t be empty — delete it instead');
      cardUpdate.preview = note.slice(0, config.previewChars);
    }

    const contentChanged = Object.keys(contentUpdate).length > 0;
    if (contentChanged) {
      tx.set(contentRef, contentUpdate, { merge: true });
      Object.assign(cardUpdate, {
        status: 'processing',
        'proc.attempts': 0,
        'proc.lastError': null,
        'proc.nextAttemptAt': null,
        'proc.reason': 'edit',
        'proc.runId': runId,
        'proc.stalls': 0,
      });
    }
    if (Object.keys(cardUpdate).length) {
      tx.update(itemRef, { ...cardUpdate, updatedAt: FieldValue.serverTimestamp() });
    }
    return contentChanged;
  });

  if (reprocessing) await enqueueProcessing(itemId, runId);
  return { status: 'ok', reprocessing };
}

const ID = /^[A-Za-z0-9]{1,64}$/;
const BAD = 'Something went wrong — try again';

function parse(data: unknown): { itemId: string; edit: ItemEdit } {
  const body = (data ?? {}) as UpdateItemRequest;
  if (typeof body.itemId !== 'string' || !ID.test(body.itemId)) {
    throw new HttpsError('invalid-argument', BAD);
  }
  const edit: ItemEdit = {};
  if (body.title !== undefined) {
    if (typeof body.title !== 'string') throw new HttpsError('invalid-argument', BAD);
    edit.title = body.title;
  }
  for (const field of TEXT_FIELDS) {
    const value = body[field];
    if (value === undefined) continue;
    if (typeof value !== 'string') throw new HttpsError('invalid-argument', BAD);
    edit[field] = value.replace(/\r\n?/g, '\n');
  }
  return { itemId: body.itemId, edit };
}

/** `updateItem` callable: owner check → validate → service. */
export async function handleUpdateItem(
  request: Pick<CallableRequest, 'auth' | 'data'>,
): Promise<UpdateItemResponse> {
  requireOwner(request);
  const { itemId, edit } = parse(request.data);
  if ((edit.title?.trim().length ?? 0) > config.maxOwnerTitleChars) {
    return { status: 'error', message: 'That title is too long' };
  }
  if (TEXT_FIELDS.some((f) => (edit[f]?.length ?? 0) > config.maxTextChars)) {
    return { status: 'error', message: 'That text is too long to save' };
  }
  try {
    return await updateItem(itemId, edit);
  } catch (err) {
    if (err instanceof CaptureError) return { status: 'error', message: err.message };
    throw err;
  }
}

export const updateItemFn = onCall((request) => handleUpdateItem(request));

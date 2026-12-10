import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
import type { CaptureResponse } from '@mimmo/shared/types/item';
import { CaptureError } from '../items/captureError';
import type { CreateItemDeps } from '../items/createItem';
import { inspectIncoming } from '../items/incoming';
import { save } from '../items/save';
import { keyMatches } from './ingestKey';
import { parseMultipart } from './multipart';

/** The Shortcut's only secret (TDD §12): 32 random bytes in Secret Manager. */
export const INGEST_KEY = defineSecret('INGEST_KEY');

export interface IngestRequest {
  method: string;
  headers: Record<string, string | string[] | undefined>;
  rawBody?: Buffer;
}

export interface IngestReply {
  httpStatus: number;
  body: CaptureResponse;
}

const header = (req: IngestRequest, name: string): string | undefined => {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
};

const reply = (httpStatus: number, message: string): IngestReply => ({
  httpStatus,
  body: { status: 'error', message },
});

/** `"2"` → 2; absent or blank → undefined; anything else → NaN (refused by `save`). */
const intField = (v: string | undefined): number | undefined =>
  v === undefined || v.trim() === '' ? undefined : /^\d+$/.test(v.trim()) ? Number(v) : NaN;

/**
 * Shortcut entry point (TDD §6.1, §11): key check → read the form → save.
 * Every reply is JSON whose `message` the Shortcut shows as-is.
 */
export async function handleIngest(
  req: IngestRequest,
  secret: string,
  deps?: CreateItemDeps,
): Promise<IngestReply> {
  if (req.method !== 'POST') return reply(405, 'Something went wrong — try again');
  if (!keyMatches(header(req, 'x-mimmo-key'), secret)) {
    return reply(401, 'Mimmo didn’t accept this Shortcut — check its key');
  }
  // iOS sends a Form with a file as multipart, and a text-only Form as urlencoded.
  const contentType = header(req, 'content-type') ?? '';
  const type = contentType.toLowerCase();
  const isForm =
    type.startsWith('multipart/form-data') || type.startsWith('application/x-www-form-urlencoded');
  if (!isForm || !req.rawBody) {
    logger.warn('ingest: not a form', { contentType, hasBody: Boolean(req.rawBody) });
    return reply(400, 'Something went wrong — try again');
  }

  try {
    const { fields, files } = await parseMultipart(contentType, req.rawBody);
    const body = await save(
      {
        // Form bodies may carry Windows line breaks; the web app sends plain \n.
        text: (fields.text ?? '').replace(/\r\n?/g, '\n'),
        url: fields.url?.replace(/\r\n?/g, '\n') || undefined,
        files: inspectIncoming(files),
        itemId: fields.itemId?.trim() || undefined,
        partIndex: intField(fields.partIndex),
        totalParts: intField(fields.totalParts),
      },
      deps,
    );
    return { httpStatus: 200, body };
  } catch (err) {
    if (err instanceof CaptureError) return reply(err.httpStatus, err.message);
    logger.error('ingest failed', err);
    return reply(500, 'Couldn’t save — try again');
  }
}

export const ingest = onRequest(
  { secrets: [INGEST_KEY], memory: '1GiB', timeoutSeconds: 120 },
  async (req, res) => {
    const { httpStatus, body } = await handleIngest(req, INGEST_KEY.value());
    res.status(httpStatus).json(body);
  },
);

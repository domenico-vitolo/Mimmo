import busboy from 'busboy';
import { config } from '@mimmo/shared/config';
import { FILE_TOO_LARGE } from '@mimmo/shared/detect/files';
import { CaptureError } from '../items/captureError';
import type { IncomingFile } from '../items/incoming';

export interface ParsedForm {
  fields: Record<string, string>;
  files: IncomingFile[];
}

const FIELDS = new Set(['url', 'text', 'itemId', 'partIndex', 'totalParts']);

/**
 * Reads the Shortcut's form body, multipart or urlencoded (TDD §6.1). Files count only
 * under the field name `file`; anything else sent as a file (an image on the
 * clipboard sent as `text`, say) is ignored.
 */
export function parseMultipart(contentType: string, body: Buffer): Promise<ParsedForm> {
  return new Promise((resolve, reject) => {
    let bb: busboy.Busboy;
    try {
      bb = busboy({
        headers: { 'content-type': contentType },
        limits: {
          fileSize: config.maxFileBytes,
          files: config.maxFilesPerItem + 1,
          fields: 20,
          fieldSize: config.maxTextChars * 4,
        },
        defParamCharset: 'utf8',
      });
    } catch {
      reject(new CaptureError('Something went wrong — try again'));
      return;
    }

    const fields: Record<string, string> = {};
    const files: IncomingFile[] = [];
    let failure: CaptureError | null = null;

    bb.on('field', (name, value, info) => {
      if (info.valueTruncated) failure ??= new CaptureError('That text is too long to save');
      if (FIELDS.has(name)) fields[name] = value;
    });
    bb.on('file', (name, stream, info) => {
      if (name !== 'file') {
        stream.resume();
        return;
      }
      const chunks: Buffer[] = [];
      stream.on('data', (c: Buffer) => chunks.push(c));
      stream.on('limit', () => (failure ??= new CaptureError(FILE_TOO_LARGE, 413)));
      stream.on('end', () => {
        files.push({
          name: info.filename || 'file',
          mime: info.mimeType,
          data: Buffer.concat(chunks),
        });
      });
    });
    bb.on('filesLimit', () => {
      failure ??= new CaptureError(`Attach at most ${config.maxFilesPerItem} files at a time`);
    });
    bb.on('error', () => reject(new CaptureError('Something went wrong — try again')));
    bb.on('close', () => (failure ? reject(failure) : resolve({ fields, files })));
    bb.end(body);
  });
}

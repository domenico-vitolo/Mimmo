import { config } from '../config';
import type { FileKind } from './detect';

const BY_EXTENSION: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  heic: 'image/heic',
  heif: 'image/heif',
  webp: 'image/webp',
};

/** The file's MIME type; falls back to the extension (Windows often reports HEIC as ""). */
export function mimeOf(name: string, reported: string): string {
  if (reported && (config.acceptedMimes as readonly string[]).includes(reported)) return reported;
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return BY_EXTENSION[ext] ?? reported;
}

/** `pdf`, `image`, or null when the type isn't accepted (TDD §6.2). */
export function fileKind(mime: string): FileKind | null {
  if (!(config.acceptedMimes as readonly string[]).includes(mime)) return null;
  return mime === 'application/pdf' ? 'pdf' : 'image';
}

export const FILE_TOO_LARGE = `File too large (max ${config.maxFileBytes / 1024 / 1024} MB)`;
export const FILE_TYPE_NOT_ACCEPTED = 'Only PDFs and photos (JPEG, PNG, HEIC, WebP) can be saved';

import type { Sharp } from 'sharp';
import { config } from '@mimmo/shared/config';
import { ProcessError } from '../processError';

const HEIC = new Set(['image/heic', 'image/heif']);
export const isHeic = (mime: string) => HEIC.has(mime);

// Loaded on first use, so functions that never touch photos (ingest, capture…) don't
// load the native module on a cold start.
let sharpModule: Promise<typeof import('sharp')> | undefined;
const loadSharp = async () => (await (sharpModule ??= import('sharp'))).default;

const unreadable = () => new ProcessError('Couldn’t read this photo', { final: true });

/**
 * Opens a photo for sharp. iPhone HEIC uses HEVC, which sharp's bundled libvips can't
 * decode (only AV1-HEIF), so those fall back to heic-decode (wasm). HEIF decoders
 * apply the stored rotation themselves, so the raw pixels are already upright.
 */
async function open(data: Buffer, mime: string): Promise<Sharp> {
  const sharp = await loadSharp();
  if (!isHeic(mime)) return sharp(data, { failOn: 'error' });
  try {
    const { data: raw, info } = await sharp(data).raw().toBuffer({ resolveWithObject: true });
    return sharp(raw, { raw: { width: info.width, height: info.height, channels: info.channels } });
  } catch {
    try {
      const { default: decode } = await import('heic-decode');
      const { width, height, data: pixels } = await decode({ buffer: data });
      return sharp(Buffer.from(pixels.buffer, pixels.byteOffset, pixels.byteLength), {
        raw: { width, height, channels: 4 },
      });
    } catch {
      throw unreadable();
    }
  }
}

/** A JPEG whose longest side is at most `px`, rotated upright from its EXIF orientation. */
const jpeg = (img: Sharp, px: number) =>
  img
    .clone()
    .rotate()
    .resize({ width: px, height: px, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: config.jpegQuality, mozjpeg: true })
    .toBuffer();

/** What one photo gives processing; the photo is decoded once for all of it. */
export interface PhotoOutputs {
  /** ≤ 1600 px copy sent to Gemini (TDD §7.1). */
  model: Buffer;
  /** 400 px thumbnail (TDD §5.8), when asked for. */
  thumb?: Buffer;
  /** Full-size JPEG of a HEIC photo, so every browser can show the kept file (TDD §6.2). */
  copy?: { data: Buffer; width: number; height: number };
}

export async function photoOutputs(
  data: Buffer,
  mime: string,
  want: { thumb: boolean },
): Promise<PhotoOutputs> {
  try {
    const img = await open(data, mime);
    const out: PhotoOutputs = { model: await jpeg(img, config.modelImagePx) };
    if (want.thumb) out.thumb = await jpeg(img, config.thumbPx);
    if (isHeic(mime)) {
      const { data: full, info } = await img
        .clone()
        .rotate()
        .jpeg({ quality: 90, mozjpeg: true })
        .toBuffer({ resolveWithObject: true });
      out.copy = { data: full, width: info.width, height: info.height };
    }
    return out;
  } catch (err) {
    if (err instanceof ProcessError) throw err;
    throw unreadable();
  }
}

/** The 400 px thumbnail of any image (PDF first pages). */
export async function thumbnail(data: Buffer, mime: string): Promise<Buffer> {
  try {
    return await jpeg(await open(data, mime), config.thumbPx);
  } catch (err) {
    if (err instanceof ProcessError) throw err;
    throw unreadable();
  }
}

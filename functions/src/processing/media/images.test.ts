import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { bookCover, heicPhoto, photo } from '../../../test/fixtures';
import { photoOutputs, thumbnail } from './images';

const forModel = async (d: Buffer, m: string) => (await photoOutputs(d, m, { thumb: false })).model;
const heicToJpeg = async (d: Buffer) =>
  (await photoOutputs(d, 'image/heic', { thumb: false })).copy!;

const size = async (b: Buffer) => {
  const m = await sharp(b).metadata();
  return { w: m.width, h: m.height, format: m.format };
};

describe('photos (TDD §7.1)', () => {
  it('thumbnail: longest side 400 px, upright from EXIF, JPEG', async () => {
    // 1200×1800 stored with orientation 6 → shown as 1800×1200.
    expect(await size(await thumbnail(await bookCover(), 'image/jpeg'))).toEqual({
      w: 400,
      h: 267,
      format: 'jpeg',
    });
  });

  it('model copy: longest side at most 1600 px, small photos not enlarged', async () => {
    expect(await size(await forModel(await bookCover(), 'image/jpeg'))).toMatchObject({
      w: 1600,
      h: 1067,
    });
    expect(await size(await forModel(await photo(300, 200), 'image/png'))).toEqual({
      w: 300,
      h: 200,
      format: 'jpeg',
    });
  });

  it('one decode gives the model copy, the thumbnail and (HEIC only) a JPEG copy', async () => {
    const jpg = await photoOutputs(await bookCover(), 'image/jpeg', { thumb: true });
    expect(await size(jpg.thumb!)).toMatchObject({ w: 400, h: 267 });
    expect(jpg.copy).toBeUndefined();
    const heic = await photoOutputs(await heicPhoto(), 'image/heic', { thumb: false });
    expect(heic.thumb).toBeUndefined();
    expect(heic.copy).toBeDefined();
  });

  it('HEIC/HEIF → JPEG at full size', async () => {
    const jpg = await heicToJpeg(await heicPhoto());
    expect(await size(jpg.data)).toEqual({ w: 2400, h: 1600, format: 'jpeg' });
    expect(await size(await thumbnail(await heicPhoto(), 'image/heic'))).toMatchObject({
      w: 400,
      h: 267,
    });
  });

  it('an unreadable photo fails for good', async () => {
    await expect(thumbnail(Buffer.from('not a photo'), 'image/jpeg')).rejects.toMatchObject({
      message: 'Couldn’t read this photo',
      final: true,
    });
    await expect(thumbnail(Buffer.from('not a photo'), 'image/heic')).rejects.toMatchObject({
      final: true,
    });
  });
});

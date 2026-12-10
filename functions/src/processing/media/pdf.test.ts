import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { scannedPdf, textPdf } from '../../../test/fixtures';
import { readPdf } from './pdf';

describe('readPdf (TDD §7.1)', () => {
  it('text PDF: text layer, metadata, first page as a 400 px thumbnail', async () => {
    const lines = Array.from(
      { length: 6 },
      (_, i) => `Line ${i}: sleep spindles and memory replay.`,
    );
    const info = await readPdf(textPdf(lines));
    expect(info.text).toContain('Line 0: sleep spindles and memory replay.');
    expect(info.pages).toBe(1);
    expect(info.title).toBe('Sleep and memory consolidation');
    expect(info.author).toBe('A. Researcher');
    expect(info.scanned).toBe(false);
    const meta = await sharp(info.thumb!).metadata();
    expect(meta.height).toBe(400);
    expect(meta.width).toBeGreaterThanOrEqual(309);
    expect(meta.width).toBeLessThanOrEqual(310);
    expect(meta.format).toBe('jpeg');
  });

  it('scanned PDF (no text layer) is flagged and still gets a thumbnail', async () => {
    const info = await readPdf(await scannedPdf());
    expect(info.scanned).toBe(true);
    expect(info.text).toBe('');
    expect(info.thumb).toBeDefined();
  });

  it('a few words on a page are not a text layer', async () => {
    expect((await readPdf(textPdf(['Page 1']))).scanned).toBe(true);
  });

  it('an unreadable PDF fails for good', async () => {
    await expect(readPdf(Buffer.from('%PDF-1.4 broken'))).rejects.toMatchObject({
      message: 'Couldn’t read this PDF',
      final: true,
    });
  });
});

import { describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/firebase', () => ({ storage: {} }));
vi.mock('../../lib/api', () => ({ captureCall: vi.fn() }));

const { planSaves } = await import('./saveCapture');

const file = (name: string, type: string, size = 10) =>
  new File([new Uint8Array(size)], name, { type });

describe('planSaves', () => {
  it('keeps photos together and puts each PDF on its own', () => {
    const a = file('a.jpg', 'image/jpeg');
    const b = file('b.png', 'image/png');
    const p1 = file('one.pdf', 'application/pdf');
    const p2 = file('two.pdf', 'application/pdf');
    expect(planSaves([a, p1, b, p2])).toEqual({ groups: [[a, b], [p1], [p2]] });
  });

  it('accepts HEIC even when the browser reports no type', () => {
    expect(planSaves([file('IMG_1.HEIC', '')])).toMatchObject({ groups: [[expect.any(File)]] });
  });

  it('refuses videos and other types', () => {
    expect(planSaves([file('clip.mov', 'video/quicktime')])).toEqual({
      error: 'Only PDFs and photos (JPEG, PNG, HEIC, WebP) can be saved',
    });
  });

  it('refuses files over 25 MB before uploading', () => {
    const big = file('big.pdf', 'application/pdf');
    Object.defineProperty(big, 'size', { value: 25 * 1024 * 1024 + 1 });
    expect(planSaves([big])).toEqual({ error: 'File too large (max 25 MB)' });
  });

  it('no files means one text-only save', () => {
    expect(planSaves([])).toEqual({ groups: [] });
  });
});

import { describe, expect, it, vi } from 'vitest';
import { resolveShortLink } from './resolveShortLink';

const fakeFetch = (finalUrl: string) =>
  vi.fn(async () => ({ url: finalUrl }) as Response) as unknown as typeof fetch;

describe('resolveShortLink', () => {
  it('follows a TikTok short link to the canonical video link', async () => {
    const f = fakeFetch('https://www.tiktok.com/@chef/video/731234?_t=x&_r=1');
    expect(await resolveShortLink('https://vm.tiktok.com/ZMabc', f)).toBe(
      'https://tiktok.com/@chef/video/731234',
    );
  });

  it('leaves other links alone without a request', async () => {
    const f = fakeFetch('unused');
    expect(await resolveShortLink('https://tiktok.com/@a/video/1', f)).toBe(
      'https://tiktok.com/@a/video/1',
    );
    expect(f).not.toHaveBeenCalled();
  });

  it('keeps the short link when TikTok redirects to a login or home page', async () => {
    for (const landing of ['https://www.tiktok.com/', 'https://www.tiktok.com/login?redirect=x']) {
      expect(await resolveShortLink('https://vm.tiktok.com/ZMabc', fakeFetch(landing))).toBe(
        'https://vm.tiktok.com/ZMabc',
      );
    }
  });

  it('keeps the short link when the lookup fails', async () => {
    const f = vi.fn(async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect(await resolveShortLink('https://vt.tiktok.com/ZSabc', f)).toBe(
      'https://vt.tiktok.com/ZSabc',
    );
  });
});

import { describe, expect, it } from 'vitest';
import { findLinks, isTikTokShortLink, normaliseUrl } from './normalise';

describe('normaliseUrl (TDD §6.3)', () => {
  it.each([
    // Instagram
    [
      'https://www.instagram.com/reel/C9xYz12AbCd/?igsh=MTc4MmM1YmI2Ng==',
      'https://instagram.com/reel/C9xYz12AbCd',
    ],
    ['https://instagram.com/reels/C9xYz12AbCd/', 'https://instagram.com/reel/C9xYz12AbCd'],
    ['https://www.instagram.com/tv/C9xYz12AbCd', 'https://instagram.com/reel/C9xYz12AbCd'],
    [
      'https://www.instagram.com/p/DAbc123/?utm_source=ig_web_copy_link&igshid=abc',
      'https://instagram.com/p/DAbc123',
    ],
    [
      'https://www.instagram.com/someuser/reel/C9xYz12AbCd/?igsh=x',
      'https://instagram.com/reel/C9xYz12AbCd',
    ],
    ['instagram.com/reel/C9xYz12AbCd', 'https://instagram.com/reel/C9xYz12AbCd'],
    ['https://m.instagram.com/p/DAbc123/#comments', 'https://instagram.com/p/DAbc123'],
    // TikTok
    [
      'https://www.tiktok.com/@chef.marco/video/7312345678901234567?is_from_webapp=1&sender_device=pc&_r=1&_t=8abc',
      'https://tiktok.com/@chef.marco/video/7312345678901234567',
    ],
    [
      'https://m.tiktok.com/@chef.marco/video/7312345678901234567',
      'https://tiktok.com/@chef.marco/video/7312345678901234567',
    ],
    ['https://vm.tiktok.com/ZMabc123/', 'https://vm.tiktok.com/ZMabc123'],
    // YouTube
    ['https://youtu.be/dQw4w9WgXcQ?si=AbCdEf', 'https://youtube.com/watch?v=dQw4w9WgXcQ'],
    [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&feature=share&t=42',
      'https://youtube.com/watch?v=dQw4w9WgXcQ',
    ],
    ['https://m.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com/watch?v=dQw4w9WgXcQ'],
    ['https://youtube.com/shorts/abc123XYZ_-?si=x', 'https://youtube.com/watch?v=abc123XYZ_-'],
    ['https://www.youtube.com/live/abc123XYZ_-', 'https://youtube.com/watch?v=abc123XYZ_-'],
    // Other sites
    [
      'https://www.Example.com/Articles/Pastry/?utm_source=x&utm_medium=y&id=5#top',
      'https://example.com/Articles/Pastry?id=5',
    ],
    ['  example.com/a/b/  ', 'https://example.com/a/b'],
    ['https://example.com/', 'https://example.com'],
    ['http://blog.example.org/post?fbclid=123&gclid=4&ref=hn', 'http://blog.example.org/post'],
  ])('%s → %s', (input, expected) => {
    expect(normaliseUrl(input)).toBe(expected);
  });

  it.each(['', 'hello world', 'notalink', 'ftp://example.com/file', 'mailto:me@example.com'])(
    'rejects %j',
    (input) => {
      expect(normaliseUrl(input)).toBeNull();
    },
  );

  it('gives the same key for the same reel shared in different ways', () => {
    const a = normaliseUrl('https://www.instagram.com/reel/C9xYz12AbCd/?igsh=abc');
    const b = normaliseUrl('instagram.com/reels/C9xYz12AbCd');
    expect(a).toBe(b);
  });
});

describe('isTikTokShortLink', () => {
  it('spots vm. and vt. links only', () => {
    expect(isTikTokShortLink('https://vm.tiktok.com/ZMabc123')).toBe(true);
    expect(isTikTokShortLink('https://vt.tiktok.com/ZSabc123')).toBe(true);
    expect(isTikTokShortLink('https://tiktok.com/@a/video/1')).toBe(false);
  });
});

describe('findLinks', () => {
  it('finds links inside text and drops trailing punctuation', () => {
    expect(findLinks('Look at https://example.com/a, and (www.foo.org/b).')).toEqual([
      'https://example.com/a',
      'www.foo.org/b',
    ]);
  });

  it('finds Instagram, TikTok and YouTube links pasted without https://', () => {
    expect(findLinks('see instagram.com/reel/abc and youtu.be/xyz')).toEqual([
      'instagram.com/reel/abc',
      'youtu.be/xyz',
    ]);
    expect(findLinks('me@instagram.com/x or notinstagram.com/y')).toEqual([]);
  });

  it('finds nothing in plain text', () => {
    expect(findLinks('Just a thought about pastries.')).toEqual([]);
  });
});

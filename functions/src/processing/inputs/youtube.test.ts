import { describe, expect, it } from 'vitest';
import { GeminiError, QuotaError } from '../../lib/gemini';
import { ProcessError } from '../processError';
import { TOO_LONG, mediaError, youtubeId, youtubeThumb } from './youtube';

describe('YouTube (TDD §7.1, §16)', () => {
  it('reads the video id of normalised and short links', () => {
    expect(youtubeId('https://youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(youtubeId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(youtubeId('https://youtube.com/watch')).toBeNull();
    expect(youtubeId(undefined)).toBeNull();
    expect(youtubeThumb('abc123XYZ')).toBe('https://i.ytimg.com/vi/abc123XYZ/hqdefault.jpg');
  });

  it('a video over the token limit is "Too long to process", for good', () => {
    const err = new GeminiError(
      'Gemini 400: The input token count (1500000) exceeds the maximum number of tokens allowed (1048576).',
    );
    const over = mediaError(err, true);
    expect(over).toBeInstanceOf(ProcessError);
    expect(over).toMatchObject({ message: TOO_LONG, final: true });
    expect(mediaError(err, false)).toMatchObject({ message: TOO_LONG, final: true }); // huge scan
  });

  it('a busy minute (429 on input tokens) is only a wait', () => {
    const perMinute = new QuotaError(
      'Gemini 429 RESOURCE_EXHAUSTED: Quota exceeded for metric: generate_content_free_tier_input_token_count',
    );
    expect(mediaError(perMinute, true)).toBe(perMinute);
  });

  it('other errors: private video message, plain quota still waits', () => {
    expect(mediaError(new GeminiError('Gemini 403: permission denied'), true)).toMatchObject({
      final: false,
      message: 'Couldn’t open this video — it may be private or removed',
    });
    const plain = new GeminiError('Gemini 400: bad request');
    expect(mediaError(plain, false)).toBe(plain);
  });
});

import { GeminiError, QuotaError } from '../../lib/gemini';
import { ProcessError } from '../processError';

/** The video id of a normalised link (`https://youtube.com/watch?v=ID`, TDD §6.3). */
export function youtubeId(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^(www|m)\./, '');
    const id = host === 'youtu.be' ? u.pathname.slice(1).split('/')[0] : u.searchParams.get('v');
    return id && /^[\w-]{6,20}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** The link Gemini reads the video from (public videos only). */
export const videoUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;

/** Thumbnail link, not stored (TDD §7.1). */
export const youtubeThumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

export const TOO_LONG = 'Too long to process';

/**
 * Turns Gemini's answer to an input that's too big (a long video, a huge scan) into a
 * final "Too long to process" (TDD §16): a 400 saying the input exceeds the model's
 * token limit. A 429 about per-minute input tokens stays a quota wait: it can just mean
 * other items used up that minute. For videos, other 400/403/404s mean private or removed.
 * Other errors pass through unchanged.
 */
export function mediaError(err: unknown, isVideo: boolean): unknown {
  if (!(err instanceof GeminiError) || err instanceof QuotaError) return err;
  const msg = err.message;
  if (/token/i.test(msg) && /(exceed|maximum|too (long|large))/i.test(msg)) {
    return new ProcessError(TOO_LONG, { final: true });
  }
  if (isVideo && /Gemini 40[034]/.test(msg)) {
    return new ProcessError('Couldn’t open this video — it may be private or removed');
  }
  return err;
}

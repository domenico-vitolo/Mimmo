import { describe, expect, it } from 'vitest';
import { detect } from './detect';
import { fileKind, mimeOf } from './files';

const REEL = 'https://www.instagram.com/reel/C9xYz12AbCd/?igsh=abc';

describe('detect (TDD §6.4)', () => {
  it('plain text is a note, kept verbatim', () => {
    const text = '  My thoughts on god.\nSecond line.  ';
    expect(detect({ text, fileKinds: [] })).toEqual({
      ok: true,
      type: 'note',
      noteText: text,
      needsContent: false,
    });
  });

  it('text with several different links is a note', () => {
    const r = detect({ text: 'Compare https://a.com/x and https://b.com/y', fileKinds: [] });
    expect(r).toMatchObject({ ok: true, type: 'note' });
  });

  it('reel link plus text is a reel with the text as owner text', () => {
    const r = detect({ text: `${REEL}\nPastry shops in Vienna: Demel, Sacher`, fileKinds: [] });
    expect(r).toEqual({
      ok: true,
      type: 'instagram_reel',
      sourceUrl: REEL,
      normalizedUrl: 'https://instagram.com/reel/C9xYz12AbCd',
      ownerText: 'Pastry shops in Vienna: Demel, Sacher',
      needsContent: false,
    });
  });

  it.each([
    [REEL, 'instagram_reel'],
    ['https://www.instagram.com/p/DAbc123/', 'instagram_post'],
    ['https://www.tiktok.com/@a/video/123', 'tiktok'],
    ['https://vm.tiktok.com/ZMabc123/', 'tiktok'],
  ])('%s alone needs content', (text, type) => {
    expect(detect({ text, fileKinds: [] })).toMatchObject({ ok: true, type, needsContent: true });
  });

  it('the same link pasted twice still needs content', () => {
    const r = detect({ text: `${REEL} ${REEL}`, fileKinds: [] });
    expect(r).toMatchObject({ type: 'instagram_reel', needsContent: true });
    expect(r).not.toHaveProperty('ownerText');
  });

  it.each([
    ['https://youtu.be/dQw4w9WgXcQ', 'youtube'],
    ['https://example.com/article', 'link'],
    ['https://instagram.com/someuser', 'link'],
  ])('%s alone is ready to process as %s', (text, type) => {
    expect(detect({ text, fileKinds: [] })).toMatchObject({ ok: true, type, needsContent: false });
  });

  it('web link with text keeps the text', () => {
    expect(detect({ text: 'Great read https://example.com/a', fileKinds: [] })).toMatchObject({
      type: 'link',
      ownerText: 'Great read',
    });
  });

  it('empty save is refused', () => {
    expect(detect({ text: '   ', fileKinds: [] })).toEqual({
      ok: false,
      message: 'Write something or attach a file',
    });
  });

  it('one PDF is a pdf item', () => {
    expect(detect({ text: 'zero-sum paper', fileKinds: ['pdf'] })).toEqual({
      ok: true,
      type: 'pdf',
      ownerText: 'zero-sum paper',
      needsContent: false,
    });
  });

  it('a PDF with other files is refused', () => {
    expect(detect({ text: '', fileKinds: ['pdf', 'image'] })).toMatchObject({ ok: false });
    expect(detect({ text: '', fileKinds: ['pdf', 'pdf'] })).toMatchObject({ ok: false });
  });

  it('several photos are one image item', () => {
    expect(detect({ text: '', fileKinds: ['image', 'image', 'image'] })).toEqual({
      ok: true,
      type: 'image',
      needsContent: false,
    });
  });

  it('photos with an Instagram post link are that post', () => {
    const r = detect({ text: 'https://instagram.com/p/DAbc123', fileKinds: ['image', 'image'] });
    expect(r).toMatchObject({ type: 'instagram_post', needsContent: false });
  });

  it('photos with another link keep everything as owner text', () => {
    const text = 'from https://example.com';
    expect(detect({ text, fileKinds: ['image'] })).toMatchObject({
      type: 'image',
      ownerText: text,
    });
  });
});

describe('file types (TDD §6.2)', () => {
  it('falls back to the extension when the browser reports nothing', () => {
    expect(mimeOf('IMG_0001.HEIC', '')).toBe('image/heic');
    expect(mimeOf('paper.pdf', 'application/pdf')).toBe('application/pdf');
    expect(mimeOf('clip.mov', 'video/quicktime')).toBe('video/quicktime');
  });

  it('accepts only PDFs and photos', () => {
    expect(fileKind('application/pdf')).toBe('pdf');
    expect(fileKind('image/webp')).toBe('image');
    expect(fileKind('video/quicktime')).toBeNull();
    expect(fileKind('image/gif')).toBeNull();
  });
});

describe('detect: a link shared from the Shortcut (url field, TDD §11)', () => {
  it('reel + clipboard words → reel with the words as owner text', () => {
    expect(detect({ url: REEL, text: 'Pastry shops in Vienna', fileKinds: [] })).toEqual({
      ok: true,
      type: 'instagram_reel',
      sourceUrl: REEL,
      normalizedUrl: 'https://instagram.com/reel/C9xYz12AbCd',
      ownerText: 'Pastry shops in Vienna',
      needsContent: false,
    });
  });

  it.each([
    ['empty clipboard', ''],
    ['the same link', 'https://instagram.com/reel/C9xYz12AbCd'],
    ['a stale, different link', 'https://example.com/old-thing'],
  ])('reel + %s → needs content', (_label, text) => {
    expect(detect({ url: REEL, text, fileKinds: [] })).toMatchObject({
      ok: true,
      type: 'instagram_reel',
      needsContent: true,
    });
    expect(detect({ url: REEL, text, fileKinds: [] })).not.toHaveProperty('ownerText');
  });

  it('the same link inside the clipboard words is removed from the owner text', () => {
    const r = detect({ url: REEL, text: `${REEL}\nDemel and Sacher`, fileKinds: [] });
    expect(r).toMatchObject({ ownerText: 'Demel and Sacher', needsContent: false });
  });

  it('an article link with no text is a link', () => {
    expect(detect({ url: 'https://blog.example.com/a', text: '', fileKinds: [] })).toEqual({
      ok: true,
      type: 'link',
      sourceUrl: 'https://blog.example.com/a',
      normalizedUrl: 'https://blog.example.com/a',
      needsContent: false,
    });
  });

  it('a url field that is not just one link is read as text', () => {
    const r = detect({ url: 'see https://a.com/x and https://b.com/y', text: '', fileKinds: [] });
    expect(r).toMatchObject({ ok: true, type: 'note' });
  });
});

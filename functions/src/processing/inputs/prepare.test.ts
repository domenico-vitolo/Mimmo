import { describe, expect, it } from 'vitest';
import type { ItemCard, ItemContent } from '@mimmo/shared/types/item';
import { fakeGemini } from '../../lib/geminiFake';
import { prepareInput as prepare } from './prepare';
import { PageError, type Page, type ReadPage } from './readPage';
import { bookCover, heicPhoto, photo, scannedPdf, textPdf } from '../../../test/fixtures';

const card = (over: Partial<ItemCard>): ItemCard =>
  ({
    type: 'note',
    status: 'processing',
    titleSetByOwner: false,
    entities: [],
    topicIds: [],
    files: [],
    proc: {},
    ...over,
  }) as ItemCard;
const pageOf =
  (p: Partial<Page>): ReadPage =>
  async (url) => ({ finalUrl: url, text: '', ...p });
const failing: ReadPage = async () => {
  throw new PageError('The page answered 404');
};
const prepareInput = (c: ItemCard, content: ItemContent, readPage?: ReadPage) =>
  prepare('item1', c, content, { gemini: fakeGemini(), ...(readPage ? { readPage } : {}) });
const ok = async (c: ItemCard, content: ItemContent, read?: ReadPage) => {
  const r = await prepareInput(c, content, read);
  if (r.status !== 'ok') throw new Error('expected ok');
  return r;
};

describe('prepareInput', () => {
  it('note: the note plus text added later', async () => {
    const r = await ok(card({}), { noteText: 'Idea', ownerText: 'More' });
    expect(r.mainText).toBe('Idea\n\nMore');
    expect(r.item).toContain('Note:\nIdea');
    expect(r.extractedText).toBeUndefined();
  });

  it('reel: the owner text is the content; none → needs_content', async () => {
    const reel = card({ type: 'instagram_reel', sourceUrl: 'https://instagram.com/reel/x' });
    const r = await ok(reel, {
      ownerText: 'Wiener Konditorei',
      extractedText: 'Wiener Konditorei',
    });
    expect(r.mainText).toBe('Wiener Konditorei');
    expect(r.extractedText).toBeUndefined(); // keeps its own extractedText (FR-13)
    expect(await prepareInput(reel, {})).toEqual({ status: 'needs_content' });
  });

  it('link: article text is sent and stored, owner text added', async () => {
    const link = card({ type: 'link', normalizedUrl: 'https://mag.example/a' });
    const r = await ok(
      link,
      { ownerText: 'read later' },
      pageOf({ title: 'T', text: 'Article body' }),
    );
    expect(r.item).toContain('Article text:\nArticle body');
    expect(r.item).toContain('Text the owner saved with the link:\nread later');
    expect(r.extractedText).toBe('Article body');
  });

  it('link: text corrected by the owner is used and the page is not read again', async () => {
    const link = card({ type: 'link', normalizedUrl: 'https://mag.example/a' });
    const r = await ok(
      link,
      { extractedText: 'Fixed article', extractedTextSetByOwner: true },
      failing,
    );
    expect(r.item).toContain('corrected by the owner):\nFixed article');
    expect(r.extractedText).toBe('Fixed article');
    expect(r.mainText).toBe('Fixed article');
  });

  it('link: og description is enough when there is no article', async () => {
    const link = card({ type: 'link', normalizedUrl: 'https://app.example/' });
    const r = await ok(link, {}, pageOf({ title: 'App', description: 'An app' }));
    expect(r.mainText).toBe('An app');
    expect(r.extractedText).toBeUndefined();
  });

  it('link: unreadable page uses the owner text, else fails', async () => {
    const link = card({ type: 'link', normalizedUrl: 'https://gone.example/' });
    expect((await ok(link, { ownerText: 'notes' }, failing)).mainText).toBe('notes');
    await expect(prepareInput(link, {}, failing)).rejects.toThrow('The page answered 404');
  });

  it('link: a share.google link landing on google → needs_content without text', async () => {
    const link = card({ type: 'link', normalizedUrl: 'https://share.google/abc' });
    const google = pageOf({ finalUrl: 'https://www.google.com/x', title: 'Google', text: '' });
    const landing: ReadPage = async () => ({
      ...(await google('')),
      finalUrl: 'https://www.google.com/x',
    });
    expect(await prepareInput(link, {}, landing)).toEqual({ status: 'needs_content' });
    expect((await ok(link, { ownerText: 'Pizza place' }, landing)).item).not.toContain(
      'Page title',
    );
  });
});

describe('prepareInput: files and video (M5)', () => {
  const memory = (files: Record<string, Buffer>) => {
    const written: Record<string, Buffer> = {};
    return {
      written,
      store: {
        read: async (p: string) => files[p] ?? Promise.reject(new Error(`missing ${p}`)),
        write: async (p: string, d: Buffer) => {
          written[p] = d;
        },
      },
    };
  };
  const file = (path: string, kind: 'image' | 'pdf', mime: string) => ({
    path,
    kind,
    mime,
    size: 1,
    sha256: 'x',
    name: path.split('/').pop()!,
  });

  it('photo: upright JPEG for the model, thumbnail, asks for the text in it', async () => {
    const { store } = memory({ 'items/i/a.jpg': await bookCover() });
    const gemini = fakeGemini();
    const r = await prepare(
      'i',
      card({ type: 'image', files: [file('items/i/a.jpg', 'image', 'image/jpeg')] }),
      {},
      { gemini, files: store },
    );
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(r.media.parts).toHaveLength(1);
    expect(r.media.parts![0]).toMatchObject({ inlineData: { mimeType: 'image/jpeg' } });
    expect(r.media.extractedText).toContain('readable text in the photos');
    expect(r.thumb).toHaveProperty('data');
    expect(r.keepModelText).toBe(true);
  });

  it('HEIC photo is stored again as JPEG', async () => {
    const { store, written } = memory({ 'items/i/b.heic': await heicPhoto() });
    const r = await prepare(
      'i',
      card({ type: 'image', files: [file('items/i/b.heic', 'image', 'image/heic')] }),
      {},
      { gemini: fakeGemini(), files: store },
    );
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(Object.keys(written)).toEqual(['items/i/b.jpg']);
    expect(r.converted.get('items/i/b.heic')).toMatchObject({
      path: 'items/i/b.jpg',
      mime: 'image/jpeg',
      name: 'b.jpg',
      width: 2400,
    });
  });

  it('text PDF: text layer and metadata in the prompt, stored as extractedText', async () => {
    const pdf = textPdf(Array.from({ length: 5 }, () => 'Slow-wave sleep strengthens memories.'));
    const { store } = memory({ 'items/i/p.pdf': pdf });
    const r = await prepare(
      'i',
      card({ type: 'pdf', files: [file('items/i/p.pdf', 'pdf', 'application/pdf')] }),
      {},
      { gemini: fakeGemini(), files: store },
    );
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(r.item).toContain('PDF title (from its metadata):\nSleep and memory consolidation');
    expect(r.item).toContain('Slow-wave sleep');
    expect(r.extractedText).toContain('Slow-wave sleep');
    expect(r.media.parts).toEqual([]);
    expect(r.media.extractedText).toBeUndefined();
    expect(r.pages.get('items/i/p.pdf')).toBe(1);
  });

  it('text corrected by the owner replaces the PDF text layer and the photo transcription', async () => {
    const pdf = textPdf(['Slow-wave sleep strengthens memories.']);
    const { store } = memory({
      'items/i/p.pdf': pdf,
      'items/i/a.jpg': await bookCover(),
    });
    const fixed = { extractedText: 'Corrected text', extractedTextSetByOwner: true };
    const r = await prepare(
      'i',
      card({ type: 'pdf', files: [file('items/i/p.pdf', 'pdf', 'application/pdf')] }),
      fixed,
      { gemini: fakeGemini(), files: store },
    );
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(r.item).not.toContain('Slow-wave sleep');
    expect(r.item).toContain('corrected by the owner):\nCorrected text');
    expect(r.extractedText).toBe('Corrected text');
    expect(r.keepModelText).toBe(false);

    const p = await prepare(
      'i',
      card({ type: 'image', files: [file('items/i/a.jpg', 'image', 'image/jpeg')] }),
      fixed,
      { gemini: fakeGemini(), files: store },
    );
    if (p.status !== 'ok') throw new Error('expected ok');
    expect(p.media.parts).toHaveLength(1); // the photo is still looked at
    expect(p.media.extractedText).toBeUndefined(); // but not transcribed again
    expect(p.keepModelText).toBe(false);
  });

  it('scanned PDF is sent inline when small, through the Files API when large', async () => {
    const scan = await scannedPdf();
    const big = Buffer.concat([scan, Buffer.alloc(16 * 1024 * 1024, 0x20)]);
    const { store } = memory({ 'items/i/s.pdf': scan, 'items/i/big.pdf': big });
    const gemini = fakeGemini();
    const pdfCard = (p: string) =>
      card({ type: 'pdf', files: [file(p, 'pdf', 'application/pdf')] });
    const small = await prepare('i', pdfCard('items/i/s.pdf'), {}, { gemini, files: store });
    if (small.status !== 'ok') throw new Error('expected ok');
    expect(small.media.parts![0]).toMatchObject({ inlineData: { mimeType: 'application/pdf' } });
    expect(small.media.extractedText).toContain('text of the scanned PDF');
    const large = await prepare('i', pdfCard('items/i/big.pdf'), {}, { gemini, files: store });
    if (large.status !== 'ok') throw new Error('expected ok');
    expect(large.media.parts![0]).toEqual({
      fileData: { fileUri: 'https://fake.gemini/files/1', mimeType: 'application/pdf' },
    });
    expect(gemini.uploads).toHaveLength(1);
  });

  it('YouTube: the video at low resolution, ytimg thumbnail link, detailed summary asked', async () => {
    const r = await ok(
      card({ type: 'youtube', normalizedUrl: 'https://youtube.com/watch?v=abc123XYZ' }),
      {},
    );
    expect(r.media.parts).toEqual([
      { fileData: { fileUri: 'https://www.youtube.com/watch?v=abc123XYZ' } },
    ]);
    expect(r.media.lowMediaResolution).toBe(true);
    expect(r.media.extractedText).toContain('at most 1500 words');
    expect(r.thumb).toEqual({ url: 'https://i.ytimg.com/vi/abc123XYZ/hqdefault.jpg' });
  });

  it('reel with screenshots but no text is processed; the model text is not kept', async () => {
    const { store } = memory({ 'items/i/a.png': await photo(200, 300) });
    const r = await prepare(
      'i',
      card({
        type: 'instagram_reel',
        sourceUrl: 'https://instagram.com/reel/x',
        files: [file('items/i/a.png', 'image', 'image/png')],
      }),
      {},
      { gemini: fakeGemini(), files: store },
    );
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(r.keepModelText).toBe(false);
    expect(r.thumb).toBeUndefined(); // reels show their type icon (MASTER §3.3)
  });
});

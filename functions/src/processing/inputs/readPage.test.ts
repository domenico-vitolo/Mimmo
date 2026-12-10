import { afterEach, describe, expect, it, vi } from 'vitest';
import { isGoogleLanding, parsePage, readPage } from './readPage';

const para = (n: number) =>
  Array.from(
    { length: n },
    (_, i) =>
      `<p>Paragraph ${i} about Viennese pastry shops, Sachertorte and coffee culture in the old town.</p>`,
  ).join('');

describe('parsePage', () => {
  it('extracts the article text and og tags', async () => {
    const html = `<html><head><title>Doc title</title>
      <meta property="og:title" content="Best cafés in Vienna">
      <meta property="og:description" content="A guide.">
      <meta property="og:site_name" content="Travel Mag"></head>
      <body><nav>Menu Home About</nav><article><h1>Best cafés</h1>${para(8)}</article></body></html>`;
    const page = await parsePage(html, 'https://mag.example/vienna');
    expect(page.title).toBe('Best cafés in Vienna');
    expect(page.description).toBe('A guide.');
    expect(page.siteName).toBe('Travel Mag');
    expect(page.text).toContain('Sachertorte');
    expect(page.text).not.toContain('Menu Home');
  });

  it('falls back to the document title and description when there is no article', async () => {
    const html = `<html><head><title>App</title><meta name="description" content="Loading…"></head><body><div id="root"></div></body></html>`;
    expect(await parsePage(html, 'https://app.example/')).toEqual({
      finalUrl: 'https://app.example/',
      title: 'App',
      description: 'Loading…',
      text: '',
    });
  });
});

describe('isGoogleLanding', () => {
  it('spots google pages', () => {
    expect(isGoogleLanding('https://www.google.com/search?q=x')).toBe(true);
    expect(isGoogleLanding('https://share.google/abc')).toBe(true);
    expect(isGoogleLanding('https://google.it/')).toBe(true);
    expect(isGoogleLanding('https://blog.example/google')).toBe(false);
  });
});

describe('readPage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads the charset from <meta charset> when the header has none', async () => {
    const html = `<html><head><meta charset="windows-1252"><title>Caffè e città</title></head><body></body></html>`;
    const bytes = Uint8Array.from(html, (c) => c.charCodeAt(0));
    vi.stubGlobal(
      'fetch',
      async () => new Response(bytes, { headers: { 'content-type': 'text/html' } }),
    );
    expect((await readPage('https://old.example/')).title).toBe('Caffè e città');
  });

  it('refuses non-web links and non-HTML answers', async () => {
    await expect(readPage('ftp://x')).rejects.toThrow('Not a web link');
    vi.stubGlobal(
      'fetch',
      async () => new Response('%PDF', { headers: { 'content-type': 'application/pdf' } }),
    );
    await expect(readPage('https://x.example/a.pdf')).rejects.toThrow('isn’t a web page');
  });
});

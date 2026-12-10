import { describe, expect, it } from 'vitest';
import { GeminiError, QuotaError, realGemini } from './gemini';

const reply = (status: number, body: unknown) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
const req = { system: 's', parts: [{ text: 't' }], schema: {} };

describe('realGemini', () => {
  it('returns the JSON answer, skipping thought parts', async () => {
    const g = realGemini('k', reply(200, {
      candidates: [{ content: { parts: [{ text: 'thinking', thought: true }, { text: '{"a":1}' }] } }],
    }));
    expect(await g.generateJson(req)).toEqual({ a: 1 });
  });

  it('turns 429 and RESOURCE_EXHAUSTED into a quota error', async () => {
    await expect(realGemini('k', reply(429, {})).generateJson(req)).rejects.toBeInstanceOf(QuotaError);
    await expect(
      realGemini('k', reply(400, { error: { status: 'RESOURCE_EXHAUSTED' } })).embed('x'),
    ).rejects.toBeInstanceOf(QuotaError);
  });

  it('other failures are plain errors', async () => {
    await expect(realGemini('k', reply(500, { error: { message: 'boom' } })).generateJson(req)).rejects.toThrow(GeminiError);
    await expect(
      realGemini('k', reply(200, { candidates: [{ content: { parts: [{ text: 'not json' }] } }] })).generateJson(req),
    ).rejects.toThrow('not JSON');
    await expect(realGemini('k', reply(200, { embedding: { values: [1, 2] } })).embed('x')).rejects.toThrow(GeminiError);
  });

  it('returns a 768-value embedding', async () => {
    const values = Array.from({ length: 768 }, () => 0.1);
    expect(await realGemini('k', reply(200, { embedding: { values } })).embed('x')).toHaveLength(768);
  });
});

describe('realGemini on 503 "high demand"', () => {
  const ok = { candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] };
  const busy = { error: { status: 'UNAVAILABLE', message: 'high demand' } };
  /** Answers in order, recording which model each call went to. */
  const script = (answers: [number, unknown][]) => {
    const models: string[] = [];
    const f = (async (url: string) => {
      models.push(/models\/([^:]+):/.exec(url)![1]!);
      const [status, body] = answers.shift()!;
      return new Response(JSON.stringify(body), { status });
    }) as unknown as typeof fetch;
    return { f, models };
  };
  const noWait = async () => undefined;

  it('re-tries the main model after a short wait', async () => {
    const { f, models } = script([[503, busy], [200, ok]]);
    expect(await realGemini('k', f, noWait).generateJson(req)).toEqual({ ok: true });
    expect(models).toEqual(['gemini-3.5-flash-lite', 'gemini-3.5-flash-lite']);
  });

  it('falls back to the older Flash-Lite when the main one stays busy', async () => {
    const { f, models } = script([[503, busy], [503, busy], [503, busy], [200, ok]]);
    expect(await realGemini('k', f, noWait).generateJson(req)).toEqual({ ok: true });
    expect(models.at(-1)).toBe('gemini-3.1-flash-lite');
  });

  it('waits as queued when everything is busy', async () => {
    const { f } = script(Array.from({ length: 4 }, () => [503, busy] as [number, unknown]));
    await expect(realGemini('k', f, noWait).generateJson(req)).rejects.toBeInstanceOf(QuotaError);
  });

  it('does not re-try a quota error', async () => {
    const { f, models } = script([[429, {}]]);
    await expect(realGemini('k', f, noWait).generateJson(req)).rejects.toBeInstanceOf(QuotaError);
    expect(models).toHaveLength(1);
  });
});

describe('realGemini.streamText', () => {
  const sseLine = (text: string) =>
    `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\r\n\r\n`;
  const sse = (pieces: string[]) =>
    new Response(
      new ReadableStream({
        start(c) {
          const all = pieces.map(sseLine).join('');
          // split mid-line to prove lines are re-joined
          for (let i = 0; i < all.length; i += 17) c.enqueue(new TextEncoder().encode(all.slice(i, i + 17)));
          c.close();
        },
      }),
      { status: 200 },
    );
  const sreq = { system: 's', turns: [{ role: 'user' as const, text: 'q' }] };
  const collect = async (it: AsyncIterable<string>) => {
    let out = '';
    for await (const t of it) out += t;
    return out;
  };

  it('yields the text pieces in order', async () => {
    const f = (async () => sse(['Hello ', 'wörld', '!'])) as unknown as typeof fetch;
    expect(await collect(realGemini('k', f).streamText(sreq))).toBe('Hello wörld!');
  });

  it('retries a 503 before the stream opens, then uses the fallback model', async () => {
    const models: string[] = [];
    const f = (async (url: string) => {
      models.push(/models\/([^:]+):/.exec(url)![1]!);
      return models.length < 4
        ? new Response(JSON.stringify({ error: { status: 'UNAVAILABLE' } }), { status: 503 })
        : sse(['ok']);
    }) as unknown as typeof fetch;
    expect(await collect(realGemini('k', f, async () => undefined).streamText(sreq))).toBe('ok');
    expect(models.at(-1)).not.toBe(models[0]);
  });

  it('a 429 is a quota error; an empty stream is an error', async () => {
    await expect(collect(realGemini('k', reply(429, {})).streamText(sreq))).rejects.toBeInstanceOf(QuotaError);
    const empty = (async () => sse([])) as unknown as typeof fetch;
    await expect(collect(realGemini('k', empty).streamText(sreq))).rejects.toThrow(GeminiError);
  });
});

import { config } from '@mimmo/shared/config';
import {
  GeminiError,
  QuotaError,
  type Gemini,
  type GenerateJsonRequest,
  type StreamTextRequest,
} from './gemini';

/** A scripted outcome for one generation call: a JSON answer, a quota error, or another error. */
export type FakeStep = 'quota' | 'error' | Error | Record<string, unknown>;

/** A scripted streamed answer: the full text (sent in small pieces), or an error. */
export type FakeStreamStep = 'quota' | 'error' | string;

export interface FakeGemini extends Gemini {
  calls: GenerateJsonRequest[];
  streamCalls: StreamTextRequest[];
  /** Answers for `streamText`, used in order, then `defaultRecallAnswer`. */
  streamScript: FakeStreamStep[];
  embedCalls: string[];
  uploads: { mimeType: string; size: number; displayName: string }[];
}

/** The text the fake sees: every text part of the request, joined. */
const inputText = (req: GenerateJsonRequest) =>
  req.parts.map((p) => ('text' in p ? p.text : '')).join('\n');

/** A plausible answer built from the input, so local runs without a key still work. */
export function defaultAnswer(req: GenerateJsonRequest): Record<string, unknown> {
  const text = inputText(req);
  const item = /BEGIN ITEM\n([\s\S]*)\nEND ITEM/.exec(text)?.[1] ?? text;
  const body = item
    .split('\n')
    .filter((line) => !/^[A-Z][\w ]*:$/.test(line))
    .join(' ')
    .trim();
  const words = body.split(/\s+/).filter(Boolean);
  return {
    title: words.slice(0, 6).join(' ') || 'Saved item',
    summary: words.slice(0, 30).join(' ') || 'Saved item.',
    language: 'en',
    entities: [],
    searchTerms: words.slice(0, 5),
    topics: [{ topic: 'Notes', subtopic: null }],
  };
}

/**
 * A plausible recall answer for keyless local runs: names the first items' titles
 * and cites up to 5 of them (refs like `[S1]` in the prompt, M7).
 */
export function defaultRecallAnswer(req: StreamTextRequest): string {
  const prompt = req.turns.at(-1)?.text ?? '';
  const found = [...prompt.matchAll(/^\[(S\d+)\][^\n]*\nTitle: ([^\n]*)/gm)].slice(0, 5);
  if (!found.length) {
    return 'Nothing saved on this.\n<<<SOURCES>>>\n{"match":"none","sources":[],"closest":[]}';
  }
  const list = found.map((m) => `- **${m[2]}**`).join('\n');
  const refs = JSON.stringify(found.map((m) => m[1]));
  return `Here is what you saved (local test answer):\n\n${list}\n<<<SOURCES>>>\n{"match":"direct","sources":${refs},"closest":[]}`;
}

/**
 * Fake Gemini for tests and keyless local emulators (plan §3.3): steps are used
 * in order, then `defaultAnswer`. Embedding steps: `embedScript`.
 */
export function fakeGemini(script: FakeStep[] = [], embedScript: ('quota' | 'error')[] = []): FakeGemini {
  const steps = [...script];
  const embedSteps = [...embedScript];
  const fake: FakeGemini = {
    calls: [],
    streamCalls: [],
    streamScript: [],
    embedCalls: [],
    uploads: [],
    async generateJson(req) {
      fake.calls.push(req);
      const step = steps.shift() ?? defaultAnswer(req);
      if (step === 'quota') throw new QuotaError();
      if (step === 'error') throw new GeminiError('Gemini 500: fake failure');
      if (step instanceof Error) throw step; // a scripted exact error
      return step;
    },
    async *streamText(req) {
      fake.streamCalls.push(req);
      const step = fake.streamScript.shift() ?? defaultRecallAnswer(req);
      if (step === 'quota') throw new QuotaError();
      if (step === 'error') throw new GeminiError('Gemini 500: fake stream failure');
      for (let i = 0; i < step.length; i += 5) {
        await Promise.resolve();
        yield step.slice(i, i + 5); // small pieces: the delimiter arrives split
      }
    },
    async embed(text) {
      fake.embedCalls.push(text);
      const step = embedSteps.shift();
      if (step === 'quota') throw new QuotaError();
      if (step === 'error') throw new GeminiError('Gemini 500: fake embedding failure');
      const v = Array.from({ length: config.embeddingDims }, (_, i) => ((text.length + i) % 7) + 1);
      const norm = Math.sqrt(v.reduce((a, b) => a + b * b, 0));
      return v.map((x) => x / norm);
    },
    async uploadFile(data, mimeType, displayName) {
      fake.uploads.push({ mimeType, size: data.length, displayName });
      return { uri: `https://fake.gemini/files/${fake.uploads.length}`, mimeType };
    },
  };
  return fake;
}

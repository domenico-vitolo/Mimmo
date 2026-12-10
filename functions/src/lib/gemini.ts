import { config } from '@mimmo/shared/config';

/** One piece of model input: text, an inline file (photos, small PDFs), or a file link (Files API, YouTube). */
export type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } }
  | { fileData: { fileUri: string; mimeType?: string } };

export interface GenerateJsonRequest {
  system: string;
  parts: GeminiPart[];
  /** JSON Schema of the answer (structured output). */
  schema: object;
  /** Low media resolution (YouTube, TDD §7.1): fewer tokens per video frame. */
  lowMediaResolution?: boolean;
}

/** A file stored in the Gemini Files API (kept by Google for 48 h). */
export interface GeminiFile {
  uri: string;
  mimeType: string;
}

/** A plain-text answer streamed piece by piece (recall, TDD §9.2). */
export interface StreamTextRequest {
  system: string;
  /** Earlier turns then the new one; the last entry is the user's (M8 adds history). */
  turns: { role: 'user' | 'model'; text: string }[];
}

/** The Gemini calls Mimmo makes (TDD §7.2, §7.4, §9.2); faked in every test. */
export interface Gemini {
  generateJson(req: GenerateJsonRequest): Promise<unknown>;
  /** Text pieces as they arrive. Quota/overload before the first piece → QuotaError. */
  streamText(req: StreamTextRequest): AsyncIterable<string>;
  embed(text: string): Promise<number[]>;
  /** Uploads a file too large to send inline (scanned PDFs over 15 MB, TDD §7.1). */
  uploadFile(data: Buffer, mimeType: string, displayName: string): Promise<GeminiFile>;
}

/**
 * Free-tier limit reached (429 / RESOURCE_EXHAUSTED), or Gemini overloaded (503):
 * the item waits as `queued` and is retried later without using an attempt (D12).
 */
export class QuotaError extends Error {
  constructor(message = 'Gemini quota reached') {
    super(message);
    this.name = 'QuotaError';
  }
}

/** 503 "high demand": a short busy spell on Google's side. */
class OverloadError extends QuotaError {}

/** Any other Gemini failure: counts as a failed attempt. */
export class GeminiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeminiError';
  }
}

const ROOT = 'https://generativelanguage.googleapis.com';
const BASE = `${ROOT}/v1beta/models`;

interface ApiError {
  error?: { code?: number; status?: string; message?: string };
}

async function post(
  apiKey: string,
  path: string,
  body: object,
  fetchImpl: typeof fetch,
  timeoutMs: number = config.geminiTimeoutMs,
): Promise<Response> {
  try {
    return await fetchImpl(`${BASE}/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new GeminiError(`Gemini unreachable: ${(err as Error).message}`);
  }
}

/** Throws the right error for a failed reply (503 → overload, 429 → quota). */
function throwFor(status: number, json: ApiError): never {
  const detail = `Gemini ${status} ${json.error?.status ?? ''}: ${(json.error?.message ?? '').slice(0, 300)}`;
  if (status === 503) throw new OverloadError(detail);
  if (status === 429 || json.error?.status === 'RESOURCE_EXHAUSTED') throw new QuotaError(detail);
  throw new GeminiError(`Gemini ${status}: ${(json.error?.message ?? '').slice(0, 200)}`);
}

async function call(
  apiKey: string,
  path: string,
  body: object,
  fetchImpl: typeof fetch,
): Promise<unknown> {
  const res = await post(apiKey, path, body, fetchImpl);
  const json = (await res.json().catch(() => ({}))) as ApiError;
  if (!res.ok || json.error) throwFor(res.status, json);
  return json;
}

interface GenerateResponse {
  candidates?: {
    finishReason?: string;
    content?: { parts?: { text?: string; thought?: boolean }[] };
  }[];
  promptFeedback?: { blockReason?: string };
}

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Tries the main model, re-trying a 503 after short waits, then the fallback model
 * once. A 503 that outlasts all of that becomes a QuotaError (the item waits, D12).
 */
async function withOverloadRetry<T>(
  run: (model: string) => Promise<T>,
  models: string[],
  sleep: (ms: number) => Promise<void>,
): Promise<T> {
  let last: unknown;
  for (const [i, model] of models.entries()) {
    const waits = i === 0 ? config.overloadRetryMs : [];
    for (let attempt = 0; attempt <= waits.length; attempt++) {
      try {
        return await run(model);
      } catch (err) {
        if (!(err instanceof OverloadError)) throw err;
        last = err;
        if (attempt < waits.length) await sleep(waits[attempt]!);
      }
    }
  }
  throw last;
}

/** The real client (REST, API key from the GEMINI_API_KEY secret). */
export function realGemini(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  sleep: (ms: number) => Promise<void> = realSleep,
): Gemini {
  return {
    generateJson: (req) =>
      withOverloadRetry(
        (model) => generateOnce(apiKey, fetchImpl, model, req),
        [config.generationModel, config.generationFallbackModel],
        sleep,
      ),

    streamText: (req) => streamText(apiKey, fetchImpl, sleep, req),

    embed: (text) =>
      withOverloadRetry((model) => embedOnce(apiKey, fetchImpl, model, text), [config.embeddingModel], sleep),

    uploadFile: (data, mimeType, displayName) =>
      uploadFile(apiKey, fetchImpl, sleep, data, mimeType, displayName),
  };
}

interface FileResource {
  name?: string;
  uri?: string;
  mimeType?: string;
  state?: 'STATE_UNSPECIFIED' | 'PROCESSING' | 'ACTIVE' | 'FAILED';
}

/** Files API resumable upload, then waits until the file is ACTIVE. */
async function uploadFile(
  apiKey: string,
  fetchImpl: typeof fetch,
  sleep: (ms: number) => Promise<void>,
  data: Buffer,
  mimeType: string,
  displayName: string,
): Promise<GeminiFile> {
  const fail = (what: string) => new GeminiError(`Gemini file upload failed (${what})`);
  const signal = () => AbortSignal.timeout(config.geminiTimeoutMs);
  let start: Response;
  try {
    start = await fetchImpl(`${ROOT}/upload/v1beta/files`, {
      method: 'POST',
      headers: {
        'x-goog-api-key': apiKey,
        'content-type': 'application/json',
        'x-goog-upload-protocol': 'resumable',
        'x-goog-upload-command': 'start',
        'x-goog-upload-header-content-length': String(data.length),
        'x-goog-upload-header-content-type': mimeType,
      },
      body: JSON.stringify({ file: { displayName } }),
      signal: signal(),
    });
  } catch (err) {
    throw new GeminiError(`Gemini unreachable: ${(err as Error).message}`);
  }
  if (start.status === 429) throw new QuotaError('Gemini 429 on file upload');
  if (start.status === 503) throw new QuotaError('Gemini 503 on file upload');
  const uploadUrl = start.headers.get('x-goog-upload-url');
  if (!start.ok || !uploadUrl) throw fail(`start ${start.status}`);

  const done = await fetchImpl(uploadUrl, {
    method: 'POST',
    headers: {
      'content-length': String(data.length),
      'x-goog-upload-offset': '0',
      'x-goog-upload-command': 'upload, finalize',
    },
    body: new Uint8Array(data),
    signal: signal(),
  }).catch((err: Error) => {
    throw new GeminiError(`Gemini unreachable: ${err.message}`);
  });
  let file = ((await done.json().catch(() => ({}))) as { file?: FileResource }).file;
  if (!done.ok || !file?.name) throw fail(`upload ${done.status}`);

  const deadline = Date.now() + config.geminiFileReadyMs;
  while (file.state === 'PROCESSING' && Date.now() < deadline) {
    await sleep(2_000);
    const res: Response = await fetchImpl(`${ROOT}/v1beta/${file.name}`, {
      headers: { 'x-goog-api-key': apiKey },
      signal: signal(),
    });
    file = ((await res.json().catch(() => ({}))) as FileResource) ?? file;
  }
  if (file.state !== 'ACTIVE' || !file.uri) throw fail(`state ${file.state ?? 'unknown'}`);
  return { uri: file.uri, mimeType: file.mimeType ?? mimeType };
}

async function generateOnce(
  apiKey: string,
  fetchImpl: typeof fetch,
  model: string,
  { system, parts, schema, lowMediaResolution }: GenerateJsonRequest,
): Promise<unknown> {
  const res = (await call(
    apiKey,
    `${model}:generateContent`,
    {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseJsonSchema: schema,
        thinkingConfig: { thinkingLevel: 'minimal' },
        ...(lowMediaResolution ? { mediaResolution: 'MEDIA_RESOLUTION_LOW' } : {}),
      },
    },
    fetchImpl,
  )) as GenerateResponse;
  if (res.promptFeedback?.blockReason) {
    throw new GeminiError(`Blocked by Gemini (${res.promptFeedback.blockReason})`);
  }
  const cand = res.candidates?.[0];
  const text = (cand?.content?.parts ?? [])
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('');
  if (!text) throw new GeminiError(`Empty Gemini answer (${cand?.finishReason ?? 'none'})`);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new GeminiError(`Gemini answer was not JSON (${cand?.finishReason ?? 'none'})`);
  }
}

/** The text of one reply chunk, without thought parts. */
function chunkText(res: GenerateResponse): string {
  return (res.candidates?.[0]?.content?.parts ?? [])
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('');
}

/**
 * `streamGenerateContent` over server-sent events. Opening the stream gets the same
 * 503 retries and fallback model as `generateJson`; once text flows there is no retry.
 */
async function* streamText(
  apiKey: string,
  fetchImpl: typeof fetch,
  sleep: (ms: number) => Promise<void>,
  { system, turns }: StreamTextRequest,
): AsyncGenerator<string> {
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: turns.map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
    generationConfig: { thinkingConfig: { thinkingLevel: 'minimal' } },
  };
  const res = await withOverloadRetry(
    async (model) => {
      const r = await post(
        apiKey,
        `${model}:streamGenerateContent?alt=sse`,
        body,
        fetchImpl,
        config.recallTimeoutMs,
      );
      if (!r.ok || !r.body) throwFor(r.status, (await r.json().catch(() => ({}))) as ApiError);
      return r;
    },
    [config.generationModel, config.generationFallbackModel],
    sleep,
  );

  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let any = false;
  const handle = function* (line: string): Generator<string> {
    if (!line.startsWith('data:')) return;
    let json: GenerateResponse & ApiError;
    try {
      json = JSON.parse(line.slice(5).trim()) as GenerateResponse & ApiError;
    } catch {
      return;
    }
    if (json.error) throwFor(json.error.code ?? 500, json);
    if (json.promptFeedback?.blockReason) {
      throw new GeminiError(`Blocked by Gemini (${json.promptFeedback.blockReason})`);
    }
    const text = chunkText(json);
    if (text) {
      any = true;
      yield text;
    }
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += value;
      let nl: number;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl).replace(/\r$/, '');
        buffer = buffer.slice(nl + 1);
        yield* handle(line);
      }
    }
    yield* handle(buffer.trim());
  } catch (err) {
    if (err instanceof QuotaError || err instanceof GeminiError) throw err;
    throw new GeminiError(`Gemini stream broke: ${(err as Error).message}`);
  } finally {
    reader.releaseLock();
  }
  if (!any) throw new GeminiError('Empty Gemini answer');
}

async function embedOnce(
  apiKey: string,
  fetchImpl: typeof fetch,
  model: string,
  text: string,
): Promise<number[]> {
  const res = (await call(
    apiKey,
    `${model}:embedContent`,
    { content: { parts: [{ text }] }, outputDimensionality: config.embeddingDims },
    fetchImpl,
  )) as { embedding?: { values?: number[] } };
  const values = res.embedding?.values;
  if (!values || values.length !== config.embeddingDims) {
    throw new GeminiError('Gemini returned no embedding');
  }
  return values;
}

import { config } from '@mimmo/shared/config';
import type { Entity } from '@mimmo/shared/types/item';
import { GeminiError } from '../lib/gemini';

const ENTITY_KINDS = ['place', 'book', 'paper', 'product', 'person', 'other'] as const;

/** Structured-output schema of the one generation call (TDD §7.2). */
export const GENERATION_SCHEMA = {
  type: 'object',
  properties: {
    // language first: the model writes fields in this order and the title depends on it (D10).
    language: { type: 'string', description: 'ISO 639-1 code of the original content.' },
    title: {
      type: 'string',
      description: 'At most 80 characters. Italian if language is "it", otherwise English.',
    },
    summary: {
      type: 'string',
      description: '2 to 4 sentences. Italian if language is "it", otherwise English.',
    },
    entities: {
      type: 'array',
      maxItems: 20,
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: [...ENTITY_KINDS] },
          name: { type: 'string' },
          details: { type: ['string', 'null'] },
        },
        required: ['kind', 'name', 'details'],
      },
    },
    searchTerms: { type: 'array', maxItems: config.maxSearchTerms, items: { type: 'string' } },
    topics: {
      type: 'array',
      minItems: 1,
      maxItems: config.maxTopicsPerItem,
      items: {
        type: 'object',
        properties: {
          topic: { type: 'string' },
          subtopic: { type: ['string', 'null'] },
        },
        required: ['topic', 'subtopic'],
      },
    },
  },
  propertyOrdering: ['language', 'title', 'summary', 'entities', 'searchTerms', 'topics'],
  required: ['language', 'title', 'summary', 'entities', 'searchTerms', 'topics'],
} as const;

/**
 * The schema with an `extractedText` field the model must fill (images, scanned PDFs,
 * YouTube, TDD §7.2); `description` says what goes in it for this item.
 */
export function schemaWithExtractedText(description: string) {
  return {
    ...GENERATION_SCHEMA,
    properties: {
      ...GENERATION_SCHEMA.properties,
      extractedText: { type: 'string', description },
    },
    propertyOrdering: [...GENERATION_SCHEMA.propertyOrdering, 'extractedText'],
    required: [...GENERATION_SCHEMA.required, 'extractedText'],
  };
}

export interface TopicPair {
  topic: string;
  subtopic: string | null;
}

/** A checked generation answer. */
export interface Generation {
  title: string;
  summary: string;
  language?: string;
  entities: Entity[];
  searchTerms: string[];
  topics: TopicPair[];
  /** Text read from images, a scan, or a video summary; absent if the model gave none. */
  extractedText?: string;
}

const str = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Cuts at a word boundary and adds "…" when longer than `max`. */
export function clampTitle(title: string, max = config.maxTitleChars): string {
  if (title.length <= max) return title;
  const cut = title.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * Validates the model's JSON (the schema's length limits aren't enforced by Gemini):
 * trims, clamps, drops bad entries. Throws when the essentials are missing.
 */
export function parseGeneration(raw: unknown): Generation {
  const o = (raw ?? {}) as Record<string, unknown>;
  const title = clampTitle(str(o.title));
  const summary = str(o.summary);
  if (!title || !summary) throw new GeminiError('AI answer had no title or summary');

  const lang = str(o.language).toLowerCase();
  const entities: Entity[] = arr(o.entities).flatMap((e) => {
    const x = (e ?? {}) as Record<string, unknown>;
    const name = str(x.name);
    if (!name) return [];
    const kind = (ENTITY_KINDS as readonly string[]).includes(str(x.kind))
      ? (str(x.kind) as Entity['kind'])
      : 'other';
    const details = str(x.details);
    return [details ? { kind, name, details } : { kind, name }];
  });

  const seen = new Set<string>();
  const topics: TopicPair[] = arr(o.topics).flatMap((t) => {
    const x = (t ?? {}) as Record<string, unknown>;
    const topic = str(x.topic).slice(0, 60);
    let subtopic: string | null = str(x.subtopic).slice(0, 60) || null;
    if (!topic) return [];
    if (subtopic && subtopic.toLowerCase() === topic.toLowerCase()) subtopic = null;
    const key = `${topic.toLowerCase()}›${subtopic?.toLowerCase() ?? ''}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ topic, subtopic }];
  });
  if (topics.length === 0) throw new GeminiError('AI answer had no topic');
  // Keeps line breaks (a transcribed page), only trims.
  const extracted =
    typeof o.extractedText === 'string' ? o.extractedText.trim().slice(0, config.maxTextChars) : '';

  return {
    title,
    summary,
    ...(/^[a-z]{2,3}$/.test(lang) ? { language: lang } : {}),
    entities,
    searchTerms: arr(o.searchTerms).map(str).filter(Boolean),
    topics: topics.slice(0, config.maxTopicsPerItem),
    ...(extracted ? { extractedText: extracted } : {}),
  };
}

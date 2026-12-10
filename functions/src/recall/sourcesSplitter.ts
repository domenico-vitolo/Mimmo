import type { MessageMatch } from '@mimmo/shared/types/chat';

/** The line between the answer text and its JSON (TDD §9.2). */
export const SOURCES_DELIMITER = '<<<SOURCES>>>';

/**
 * Splits the model's stream into answer text and the part after `<<<SOURCES>>>`
 * (TDD §9.3). `push` returns the text that is safe to show now: the last
 * characters are held back while they could still be the start of the delimiter,
 * so a partial `<<<SOU…` never reaches the screen.
 */
export class SourcesSplitter {
  private pending = '';
  private answer = '';
  private after: string | null = null;

  push(chunk: string): string {
    if (this.after !== null) {
      this.after += chunk;
      return '';
    }
    this.pending += chunk;
    const at = this.pending.indexOf(SOURCES_DELIMITER);
    if (at >= 0) {
      const out = this.pending.slice(0, at);
      this.after = this.pending.slice(at + SOURCES_DELIMITER.length);
      this.pending = '';
      return this.emit(out);
    }
    const keep = heldBack(this.pending);
    const out = this.pending.slice(0, this.pending.length - keep);
    this.pending = this.pending.slice(this.pending.length - keep);
    return this.emit(out);
  }

  /** End of stream: what's left to show, the whole answer text, and the raw tail (null = no delimiter). */
  end(): { rest: string; answer: string; tail: string | null } {
    const rest = this.after === null ? this.emit(this.pending) : '';
    this.pending = '';
    if (this.after === null) {
      // The model wrote the JSON but skipped the delimiter line: don't save it as text.
      const at = this.answer.lastIndexOf('{"match"');
      if (at >= 0) {
        return { rest, answer: this.answer.slice(0, at).trim(), tail: this.answer.slice(at) };
      }
    }
    return { rest, answer: this.answer.trim(), tail: this.after };
  }

  private emit(text: string): string {
    this.answer += text;
    return text;
  }
}

/** How many trailing characters could be the start of the delimiter. */
function heldBack(text: string): number {
  const max = Math.min(text.length, SOURCES_DELIMITER.length - 1);
  for (let n = max; n > 0; n--) {
    if (SOURCES_DELIMITER.startsWith(text.slice(text.length - n))) return n;
  }
  return 0;
}

export interface ParsedSources {
  match: MessageMatch;
  sources: string[];
  closest: string[];
}

/**
 * Reads the JSON after the delimiter and keeps only refs that were candidates
 * (TDD §9.3: invented ids are dropped), mapped to item ids, without repeats.
 * A missing or broken tail gives a direct answer with no sources.
 */
export function parseSources(
  tail: string | null,
  refs: ReadonlyMap<string, string>,
  maxClosest: number,
): ParsedSources {
  let raw: unknown = null;
  if (tail) {
    const start = tail.indexOf('{');
    const stop = tail.lastIndexOf('}');
    if (start >= 0 && stop > start) {
      try {
        raw = JSON.parse(tail.slice(start, stop + 1));
      } catch {
        raw = null;
      }
    }
  }
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const ids = (value: unknown) => {
    const out: string[] = [];
    for (const v of Array.isArray(value) ? value : []) {
      if (typeof v !== 'string') continue;
      const id = refs.get(
        v
          .trim()
          .replace(/^\[|\]$/g, '')
          .toUpperCase(),
      );
      if (id && !out.includes(id)) out.push(id);
    }
    return out;
  };
  const match: MessageMatch = obj.match === 'none' ? 'none' : 'direct';
  const sources = match === 'none' ? [] : ids(obj.sources);
  const closest = match === 'none' ? ids(obj.closest ?? obj.sources).slice(0, maxClosest) : [];
  return { match, sources, closest };
}

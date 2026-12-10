import { describe, expect, it } from 'vitest';
import { buildRequest, itemBlock, outputLanguage, SYSTEM_PROMPT } from './prompt';

describe('language rule (D10)', () => {
  it.each([
    ['it', 'it'],
    ['IT', 'it'],
    ['en', 'en'],
    ['de', 'en'],
    ['fr', 'en'],
    [undefined, 'en'],
  ])('content in %s → title and summary in %s', (lang, out) => {
    expect(outputLanguage(lang)).toBe(out);
  });

  it('is spelled out in the instructions, with topic names always English', () => {
    expect(SYSTEM_PROMPT).toContain(
      'If the original content is Italian, write the title and summary in Italian',
    );
    expect(SYSTEM_PROMPT).toContain('If it is in ANY other language, write them in English');
    expect(SYSTEM_PROMPT).toContain('ALWAYS in English');
  });
});

describe('buildRequest', () => {
  it('lists existing topics with their subtopics, then the item', () => {
    const item = itemBlock('note', [
      { label: 'Note', text: 'Torta Sacher da Demel' },
      { label: 'Empty', text: '  ' },
    ]);
    const req = buildRequest(item, [
      { name: 'Travel', parent: null },
      { name: 'Vienna', parent: 'Travel' },
      { name: 'Philosophy', parent: null },
    ]);
    const text = (req.parts[0] as { text: string }).text;
    expect(text).toContain('- Travel\n  - Vienna\n- Philosophy');
    expect(text).toContain('BEGIN ITEM\nNote:\nTorta Sacher da Demel\nEND ITEM');
    expect(text).not.toContain('Empty');
    expect(text).toContain('This item is a note the owner wrote.');
  });

  it('says when there are no topics yet', () => {
    const text = (buildRequest('x', []).parts[0] as { text: string }).text;
    expect(text).toContain('(none yet)');
  });
});

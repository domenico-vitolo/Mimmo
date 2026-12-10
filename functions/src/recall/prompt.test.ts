import { describe, expect, it } from 'vitest';
import { candidateBlock, type Candidate } from './candidates';
import { RECALL_SYSTEM, recallPrompt, recallRequest } from './prompt';

const note: Candidate = {
  ref: 'S1',
  itemId: 'n1',
  type: 'note',
  createdAt: new Date('2026-02-14T10:00:00Z'),
  title: 'Doubt and faith',
  entities: [],
  text: 'x'.repeat(5000),
};
const reel: Candidate = {
  ref: 'S2',
  itemId: 'r1',
  type: 'instagram_reel',
  createdAt: new Date('2026-12-03T10:00:00Z'),
  title: 'Pastry shops in Vienna',
  summary: 'Three Konditoreien in Vienna.',
  entities: [{ kind: 'place', name: 'Café Demel', details: 'Vienna' }],
  link: 'https://www.instagram.com/reel/abc/',
  text: 'y'.repeat(2000),
};

describe('candidateBlock', () => {
  it('notes: ref, type, date, title and up to 4,000 characters of text', () => {
    const block = candidateBlock(note);
    expect(block).toMatch(
      /^\[S1\] Note \(the owner’s own words\) · saved 14 Feb 2026\nTitle: Doubt and faith\nText:\n/,
    );
    expect(block).toContain(`${'x'.repeat(4000)} […]`);
    expect(block).not.toContain('x'.repeat(4001));
  });

  it('others: summary, mentions, link and up to 1,500 characters of text', () => {
    const block = candidateBlock(reel);
    expect(block).toContain('[S2] Instagram reel · saved 3 Dec 2026');
    expect(block).toContain('Summary: Three Konditoreien in Vienna.');
    expect(block).toContain('Mentions: Café Demel (place, Vienna)');
    expect(block).toContain('Link: https://www.instagram.com/reel/abc/');
    expect(block).toContain(`${'y'.repeat(1500)} […]`);
    expect(block).not.toContain('y'.repeat(1501));
  });
});

describe('recall prompt', () => {
  it('lists the candidates, then the question', () => {
    const text = recallPrompt('Pasticcerie a Vienna?', [note, reel]);
    expect(text.indexOf('[S1]')).toBeLessThan(text.indexOf('[S2]'));
    expect(text).toMatch(
      /QUESTION \(reply in the language of this question[^\n]*\)\nPasticcerie a Vienna\?$/,
    );
  });

  it('says so when there are no candidates', () => {
    expect(recallPrompt('q', [])).toContain('(none');
  });

  it('system prompt carries the TDD §9.2 rules and the output format', () => {
    expect(RECALL_SYSTEM).toContain('language of the QUESTION');
    expect(RECALL_SYSTEM).toContain('Nothing saved on this.');
    expect(RECALL_SYSTEM).toContain('never invent');
    expect(RECALL_SYSTEM).toContain('<<<SOURCES>>>');
    expect(recallRequest('q', []).turns).toHaveLength(1);
    expect(RECALL_SYSTEM).toContain('the second note');
  });

  it('follow-ups: earlier messages come first, answers in the output format with today’s refs', () => {
    const { turns } = recallRequest(
      'show me the second note in full',
      [note, reel],
      [
        { role: 'user', text: 'thoughts on god' },
        {
          role: 'assistant',
          text: 'You wrote two notes.',
          match: 'direct',
          sourceItemIds: ['gone', 'r1', 'n1'],
          closestItemIds: [],
        },
      ],
    );
    expect(turns.map((t) => t.role)).toEqual(['user', 'model', 'user']);
    expect(turns[0]!.text).toBe('thoughts on god');
    expect(turns[1]!.text).toBe(
      'You wrote two notes.\n<<<SOURCES>>>\n{"match":"direct","sources":["S2","S1"],"closest":[]}',
    );
    expect(turns[2]!.text).toMatch(/^SAVED ITEMS\n\[S1\]/);
    expect(turns[2]!.text).toMatch(/show me the second note in full$/);
  });

  it('an older answer whose items all dropped out gets no empty sources line', () => {
    const { turns } = recallRequest(
      'q',
      [note],
      [
        { role: 'user', text: 'old' },
        { role: 'assistant', text: 'Old answer.', match: 'direct', sourceItemIds: ['gone'] },
      ],
    );
    expect(turns[1]!.text).toBe('Old answer.');
  });
});

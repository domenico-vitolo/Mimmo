import { describe, expect, it } from 'vitest';
import { shapeHistory, type PastMessage } from './history';

const q = (text: string): PastMessage => ({ role: 'user', text });
const a = (text: string, over: Partial<PastMessage> = {}): PastMessage => ({
  role: 'assistant',
  text,
  match: 'direct',
  sourceItemIds: [],
  closestItemIds: [],
  ...over,
});

describe('shapeHistory', () => {
  it('an empty chat has nothing to add', () => {
    expect(shapeHistory([])).toEqual({ messages: [], previousSources: [] });
  });

  it('keeps answered pairs, the previous question and the previous answer’s sources', () => {
    const h = shapeHistory([
      q('pastry shops'),
      a('Demel', { sourceItemIds: ['r1', 'r2'] }),
      q('thoughts on god'),
      a('Two notes', { sourceItemIds: ['n1', 'n2'] }),
    ]);
    expect(h.messages.map((m) => m.text)).toEqual([
      'pastry shops',
      'Demel',
      'thoughts on god',
      'Two notes',
    ]);
    expect(h.previousQuestion).toBe('thoughts on god');
    expect(h.previousSources).toEqual(['n1', 'n2']);
  });

  it('skips failed answers with their question, and a question left unanswered', () => {
    const h = shapeHistory([
      q('pastry shops'),
      a('Demel', { sourceItemIds: ['r1'] }),
      q('again'),
      a('AI limit', { failed: true }),
      q('lost'),
    ]);
    expect(h.messages.map((m) => m.text)).toEqual(['pastry shops', 'Demel']);
    expect(h.previousQuestion).toBe('pastry shops');
    expect(h.previousSources).toEqual(['r1']);
  });

  it('overlapping calls (Q1, Q2, A1, A2) pair each answer with its own question', () => {
    const h = shapeHistory([
      { ...q('pastry'), id: 'u1' },
      { ...q('god'), id: 'u2' },
      a('Demel', { replyTo: 'u1', sourceItemIds: ['r1'] }),
      a('Two notes', { replyTo: 'u2', sourceItemIds: ['n1'] }),
    ]);
    expect(h.messages.map((m) => m.text)).toEqual(['pastry', 'Demel', 'god', 'Two notes']);
    expect(h.previousQuestion).toBe('god');
    expect(h.previousSources).toEqual(['n1']);
  });

  it('only the last 6 messages; a no-match answer passes on its closest items', () => {
    const msgs: PastMessage[] = [];
    for (let i = 1; i <= 5; i++) msgs.push(q(`q${i}`), a(`a${i}`, { sourceItemIds: [`s${i}`] }));
    msgs.push(q('q6'), a('Nothing saved on this.', { match: 'none', closestItemIds: ['c1'] }));
    const h = shapeHistory(msgs);
    expect(h.messages.map((m) => m.text)).toEqual([
      'q4',
      'a4',
      'q5',
      'a5',
      'q6',
      'Nothing saved on this.',
    ]);
    expect(h.previousSources).toEqual(['c1']);
  });
});

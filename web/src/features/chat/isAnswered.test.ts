import { describe, expect, it } from 'vitest';
import type { MessageEntry } from '../../lib/chats';
import { isAnswered, isQuestionSaved } from './recallStore';

const msg = (id: string, role: 'user' | 'assistant', text: string) =>
  ({ id, role, text, createdAt: null }) as MessageEntry;

describe('isAnswered', () => {
  const pending = { question: 'pastry?', after: 0 };

  it('false while only the question is saved', () => {
    expect(isAnswered([msg('u1', 'user', 'pastry?')], pending)).toBe(false);
  });

  it('true once an answer follows the question, even without the reply (dropped connection)', () => {
    expect(isAnswered([msg('u1', 'user', 'pastry?'), msg('a1', 'assistant', 'Yes')], pending)).toBe(
      true,
    );
  });

  it('an older answer to another question does not count', () => {
    const list = [
      msg('u0', 'user', 'god?'),
      msg('a0', 'assistant', 'x'),
      msg('u1', 'user', 'pastry?'),
    ];
    expect(isAnswered(list, pending)).toBe(false);
  });

  it('a follow-up repeating an earlier question waits for its own answer', () => {
    const list = [msg('u0', 'user', 'pastry?'), msg('a0', 'assistant', 'x')];
    expect(isAnswered(list, { ...pending, after: 2 })).toBe(false);
    expect(isQuestionSaved(list, { after: 2 })).toBe(false);
    const more = [...list, msg('u1', 'user', 'pastry?')];
    expect(isQuestionSaved(more, { after: 2 })).toBe(true);
    expect(isAnswered([...more, msg('a1', 'assistant', 'y')], { ...pending, after: 2 })).toBe(true);
  });

  it('true when the saved message id matches', () => {
    expect(isAnswered([msg('a9', 'assistant', 'x')], { ...pending, messageId: 'a9' })).toBe(true);
  });
});

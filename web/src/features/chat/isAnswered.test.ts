import { describe, expect, it } from 'vitest';
import type { MessageEntry } from '../../lib/chats';
import { isAnswered } from './recallStore';

const msg = (id: string, role: 'user' | 'assistant', text: string) =>
  ({ id, role, text, createdAt: null }) as MessageEntry;

describe('isAnswered', () => {
  const pending = { question: 'pastry?', text: 'Partial', status: 'error' as const };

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

  it('true when the saved message id matches', () => {
    expect(isAnswered([msg('a9', 'assistant', 'x')], { ...pending, messageId: 'a9' })).toBe(true);
  });
});

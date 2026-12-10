import { describe, expect, it } from 'vitest';
import type { RecallChunk, RecallResponse } from '@mimmo/shared/types/chat';
import { pendingAnswer, startRecall, type RecallStream } from './recallStore';

const done = (chatId: string): RecallResponse => ({
  chatId,
  messageId: 'm2',
  match: 'direct',
  sourceItemIds: [],
  closestItemIds: [],
});

/** A fake callable: yields `chunks`, then (or instead) fails with `fail`. */
function fake(chunks: RecallChunk[], fail?: Error): RecallStream {
  return async () => {
    let finish!: (r: RecallResponse) => void;
    let failData!: (e: Error) => void;
    const data = new Promise<RecallResponse>((res, rej) => {
      finish = res;
      failData = rej;
    });
    async function* stream() {
      for (const c of chunks) {
        await Promise.resolve();
        yield c;
      }
      if (fail) {
        failData(fail);
        throw fail;
      }
      const first = chunks[0];
      finish(done(first && 'chatId' in first ? first.chatId : 'c0'));
    }
    return { stream: stream(), data };
  };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('startRecall', () => {
  it('a failed answer shows the saved reason from the final reply', async () => {
    const call: RecallStream = async () => ({
      stream: (async function* () {
        yield { chatId: 'c3' };
      })(),
      data: Promise.resolve({ ...done('c3'), failed: true, text: 'AI limit used up' }),
    });
    const id = await startRecall(call, 'q');
    await settle();
    expect(pendingAnswer(id)).toMatchObject({ status: 'error', error: 'AI limit used up' });
  });

  it('resolves with the chat id at the first chunk and streams text into the store', async () => {
    const id = await startRecall(fake([{ chatId: 'c1' }, { text: 'Hel' }, { text: 'lo' }]), 'q?');
    expect(id).toBe('c1');
    expect(pendingAnswer('c1')).toMatchObject({ question: 'q?', status: 'waiting', text: '' });
    await settle();
    expect(pendingAnswer('c1')).toEqual({
      after: 0,
      question: 'q?',
      text: 'Hello',
      status: 'done',
      messageId: 'm2',
      match: 'direct',
      sourceItemIds: [],
      closestItemIds: [],
    });
  });

  it('rejects when the call fails before the chat exists', async () => {
    await expect(startRecall(fake([], new Error('offline')), 'q')).rejects.toThrow('offline');
  });

  it('a failure after the chat exists becomes an error on the pending answer', async () => {
    const id = await startRecall(fake([{ chatId: 'c2' }, { text: 'Par' }], new Error('boom')), 'q');
    await settle();
    expect(pendingAnswer(id)).toMatchObject({
      status: 'error',
      text: 'Par',
      error: 'Something went wrong — try again.',
    });
  });
});

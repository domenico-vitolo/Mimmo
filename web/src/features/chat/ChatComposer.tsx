import { useState } from 'react';
import { AskField } from '../../components/AskField';
import { recallCall } from '../../lib/api';
import { useKeyboardInset } from '../../lib/useKeyboardInset';
import { recallErrorMessage, startRecall } from './recallStore';
import './ChatComposer.css';

/**
 * Follow-up composer, pinned at the bottom of a chat (MASTER §3.6, FR-26): the
 * question goes to the same chat. `after` = messages already in it, so the screen
 * knows which saved messages belong to the new question.
 */
export function ChatComposer({
  chatId,
  after,
  answering,
}: {
  chatId: string;
  after: number;
  /** An answer is still streaming in this chat: wait for it. */
  answering: boolean;
}) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useKeyboardInset();

  const ask = async (question: string) => {
    setAsking(true);
    setError(null);
    try {
      await startRecall((d) => recallCall.stream(d), question, chatId, after);
      return true;
    } catch (err) {
      setError(recallErrorMessage(err));
      return false;
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="chat-composer">
      <AskField
        label="Follow-up question"
        placeholder="Ask a follow-up…"
        busy={asking || answering}
        onAsk={ask}
      />
      {error && (
        <p className="chat-composer-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

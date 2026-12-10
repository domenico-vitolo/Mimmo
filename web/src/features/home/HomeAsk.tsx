import { useState } from 'react';
import { useNavigate } from 'react-router';
import { AskField } from '../../components/AskField';
import { recallCall } from '../../lib/api';
import { useKeyboardInset } from '../../lib/useKeyboardInset';
import { recallErrorMessage, startRecall } from '../chat/recallStore';

/**
 * Home ask bar (MASTER §3.1): the only way to start a chat. Pinned above the tab
 * bar on phone (riding on the keyboard), inline under the heading on desktop.
 * Opens `/chat/:id` as soon as the server has made the chat.
 */
export function HomeAsk() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useKeyboardInset();

  const ask = async (question: string) => {
    setBusy(true);
    setError(null);
    try {
      const chatId = await startRecall((d) => recallCall.stream(d), question);
      void navigate(`/chat/${chatId}`);
      return true;
    } catch (err) {
      setError(recallErrorMessage(err));
      setBusy(false);
      return false;
    }
  };

  return (
    <div className="home-ask">
      <AskField
        label="Ask Mimmo"
        placeholder="Ask your second brain anything..."
        busy={busy}
        onAsk={ask}
      />
      {error && (
        <p className="home-ask-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

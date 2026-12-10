import { useState, type FormEvent } from 'react';
import { ArrowUp, LoaderCircle } from 'lucide-react';
import { config } from '@mimmo/shared/config';
import './AskField.css';

/**
 * The rounded question field with the send button inside (MASTER §3.1 ask bar,
 * §3.6 composer). Keeps the typed text if sending fails.
 */
export function AskField({
  label,
  placeholder,
  busy,
  onAsk,
}: {
  label: string;
  placeholder: string;
  busy: boolean;
  /** Resolves true when the question was taken (the field then empties). */
  onAsk: (question: string) => Promise<boolean>;
}) {
  const [text, setText] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const question = text.trim();
    if (!question || busy) return;
    if (await onAsk(question)) setText('');
  };

  return (
    <form className="ask" onSubmit={(e) => void submit(e)}>
      <input
        aria-label={label}
        placeholder={placeholder}
        autoComplete="off"
        enterKeyHint="send"
        maxLength={config.maxQuestionChars}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button
        type="submit"
        className="ask-send"
        aria-label={busy ? 'Asking…' : 'Ask'}
        disabled={busy || !text.trim()}
      >
        {busy ? (
          <LoaderCircle aria-hidden="true" className="icon ask-spin" />
        ) : (
          <ArrowUp aria-hidden="true" className="icon" />
        )}
      </button>
    </form>
  );
}

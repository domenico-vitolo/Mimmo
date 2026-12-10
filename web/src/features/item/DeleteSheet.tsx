import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Sheet } from '../../components/Sheet';
import './ItemSheets.css';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Deletes; resolves to an error message, or null when it's gone. */
  onConfirm: () => Promise<string | null>;
}

/** Delete confirmation (MASTER §3.5 "Delete with confirm", D14: permanent). */
export function DeleteSheet({ open, onClose, onConfirm }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    const problem = await onConfirm();
    setBusy(false);
    if (problem) setError(problem);
  }

  return (
    <Sheet open={open} onClose={onClose} labelledBy="delete-title">
      <h2 id="delete-title">Delete this item?</h2>
      <p className="item-sheet-text">
        It’s removed from Mimmo for good, with its files. This can’t be undone.
      </p>
      {error && (
        <p className="item-sheet-error" role="alert">
          {error}
        </p>
      )}
      <div className="item-sheet-actions">
        <button type="button" className="btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn-ghost item-danger-btn"
          disabled={busy}
          onClick={() => void confirm()}
        >
          <Trash2 aria-hidden="true" className="item-small-icon" />
          {busy ? 'Deleting…' : 'Delete'}
        </button>
      </div>
    </Sheet>
  );
}

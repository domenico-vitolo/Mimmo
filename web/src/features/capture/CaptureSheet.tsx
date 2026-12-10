import { useEffect, useRef, useState } from 'react';
import { CircleX, Paperclip, X } from 'lucide-react';
import { Sheet } from '../../components/Sheet';
import { useOwnerUid } from '../auth/useOwnerUid';
import { registerSheetDrop } from './captureDrop';
import { saveCapture } from './saveCapture';
import { useSaveFeedback } from './useSaveFeedback';
import './CaptureSheet.css';

const ACCEPT = 'application/pdf,image/jpeg,image/png,image/heic,image/heif,image/webp,.heic,.heif';

/** Capture sheet (MASTER §3.2): one box, Attach file, Save. Never asks for title or tags. */
export function CaptureSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const uid = useOwnerUid();
  const feedback = useSaveFeedback();
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  // While open, files dropped anywhere on the window are attached here, not saved on their own.
  useEffect(() => {
    if (!open) return;
    return registerSheetDrop((dropped) => setFiles((prev) => [...prev, ...dropped]));
  }, [open]);

  const empty = !text.trim() && files.length === 0;

  async function save() {
    if (empty || saving) return;
    setSaving(true);
    setError(null);
    const outcome = await saveCapture(uid, text, files);
    setSaving(false);
    if (outcome.kind === 'error') {
      // Keep only what still needs saving, so a retry doesn't answer "Already saved".
      const done = outcome.doneFiles ?? [];
      if (done.length) setFiles(files.filter((f) => !done.includes(f)));
      if (outcome.textDone && done.length) setText('');
      setError(outcome.message);
      return;
    }
    setText('');
    setFiles([]);
    onClose();
    feedback(outcome);
  }

  return (
    <Sheet open={open} onClose={onClose} labelledBy="capture-title">
      <h2 id="capture-title" className="capture-title">
        Capture something
      </h2>
      <textarea
        className="capture-box"
        aria-label="Note, link or text"
        placeholder="Write a note, paste a link — or a link plus the text about it"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {files.length > 0 && (
        <ul className="capture-files" aria-label="Attached files">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="capture-file">
              <span className="capture-file-name">{f.name}</span>
              <button
                type="button"
                className="capture-file-remove"
                aria-label={`Remove ${f.name}`}
                onClick={() => setFiles(files.filter((_, j) => j !== i))}
              >
                <X aria-hidden="true" className="capture-small-icon" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p className="capture-error" role="alert">
          <CircleX aria-hidden="true" className="capture-small-icon" />
          {error}
        </p>
      )}
      <div className="capture-actions">
        <button type="button" className="btn-ghost" onClick={() => picker.current?.click()}>
          <Paperclip aria-hidden="true" className="capture-small-icon" />
          Attach file
        </button>
        <input
          ref={picker}
          type="file"
          multiple
          accept={ACCEPT}
          hidden
          onChange={(e) => {
            setFiles([...files, ...Array.from(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          className="btn-primary"
          disabled={empty || saving}
          onClick={() => void save()}
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </Sheet>
  );
}

import { useId, useRef, useState } from 'react';
import { ImagePlus, TriangleAlert, X } from 'lucide-react';
import type { ItemType } from '@mimmo/shared/types/item';
import './NeedsContentBanner.css';

const IMAGES = 'image/jpeg,image/png,image/heic,image/heif,image/webp,.heic,.heif';

const NOUN: Partial<Record<ItemType, string>> = {
  instagram_reel: 'reel',
  instagram_post: 'post',
  tiktok: 'TikTok',
  link: 'link',
};

interface Props {
  type: ItemType;
  /** Sends the text and images; resolves to an error message, or null when saved. */
  onSubmit: (text: string, files: File[]) => Promise<string | null>;
}

/**
 * Yellow banner on an item that needs content (MASTER §3.5, FR-15): a paste box,
 * Add images, and Save. The added material is processed onto the same item.
 */
export function NeedsContentBanner({ type, onSubmit }: Props) {
  const titleId = useId();
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const empty = !text.trim() && files.length === 0;

  async function save() {
    if (empty || saving) return;
    setSaving(true);
    setError(null);
    const problem = await onSubmit(text, files);
    setSaving(false);
    if (problem) {
      setError(problem);
      return;
    }
    setText('');
    setFiles([]);
  }

  return (
    <section className="needs" aria-labelledby={titleId}>
      <p id={titleId} className="needs-title">
        <TriangleAlert aria-hidden="true" className="needs-icon" />
        This {NOUN[type] ?? 'item'} needs content — paste the text or add screenshots
      </p>
      <textarea
        className="needs-box"
        aria-label="Text to add"
        placeholder="Paste the text here"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {files.length > 0 && (
        <ul className="needs-files" aria-label="Images to add">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="needs-file">
              <span className="needs-file-name">{f.name}</span>
              <button
                type="button"
                className="needs-file-remove"
                aria-label={`Remove ${f.name}`}
                onClick={() => setFiles(files.filter((_, j) => j !== i))}
              >
                <X aria-hidden="true" className="needs-small-icon" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p className="needs-error" role="alert">
          {error}
        </p>
      )}
      <div className="needs-actions">
        <button type="button" className="btn-ghost" onClick={() => picker.current?.click()}>
          <ImagePlus aria-hidden="true" className="needs-small-icon" />
          Add images
        </button>
        <input
          ref={picker}
          type="file"
          multiple
          accept={IMAGES}
          hidden
          data-testid="needs-picker"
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
    </section>
  );
}

import { useState } from 'react';
import { config } from '@mimmo/shared/config';
import type { ItemContent, ItemType, UpdateItemRequest } from '@mimmo/shared/types/item';
import { Sheet } from '../../components/Sheet';
import './ItemSheets.css';

type Field = 'noteText' | 'ownerText' | 'extractedText';
export type ItemEdit = Omit<UpdateItemRequest, 'itemId'>;

/** The text fields the owner can correct, by type (FR-11, TDD §7.6). */
export function editableFields(
  type: ItemType,
  content: ItemContent,
): { field: Field; label: string }[] {
  if (type === 'note') {
    return [
      { field: 'noteText', label: 'Note' },
      ...(content.ownerText ? [{ field: 'ownerText' as const, label: 'Added later' }] : []),
    ];
  }
  // Reels and TikToks: the owner's text is the transcript (FR-13).
  if (type === 'instagram_reel' || type === 'tiktok') {
    return [{ field: 'ownerText', label: 'Transcript' }];
  }
  return [
    { field: 'ownerText', label: 'Text you saved with it' },
    { field: 'extractedText', label: 'Transcript / extracted text' },
  ];
}

interface Props {
  open: boolean;
  onClose: () => void;
  type: ItemType;
  title: string;
  content: ItemContent;
  /** Saves what changed; resolves to an error message, or null when saved. */
  onSave: (edit: ItemEdit) => Promise<string | null>;
}

/** Edit sheet (MASTER §3.5 `…` → Edit): title and the item's texts. Only changes are sent. */
export function EditSheet(props: Props) {
  return (
    <Sheet open={props.open} onClose={props.onClose} labelledBy="edit-title">
      {/* Mounted on open, so it starts from the current values every time. */}
      {props.open && <EditForm {...props} />}
    </Sheet>
  );
}

function EditForm({ onClose, type, onSave, ...live }: Props) {
  // Compared against the values the form opened with: the live ones may change while it's
  // open (the item finishes processing), and untouched fields must not count as edits.
  const [{ title, content }] = useState(() => ({ title: live.title, content: live.content }));
  const fields = editableFields(type, content);
  const [draftTitle, setDraftTitle] = useState(title);
  const [texts, setTexts] = useState<Partial<Record<Field, string>>>(() => ({
    noteText: content.noteText ?? '',
    ownerText: content.ownerText ?? '',
    extractedText: content.extractedText ?? '',
  }));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    const edit: ItemEdit = {};
    if (draftTitle.trim() !== title.trim()) edit.title = draftTitle.trim();
    for (const { field } of fields) {
      const value = texts[field] ?? '';
      if (value !== (content[field] ?? '')) edit[field] = value;
    }
    if (Object.keys(edit).length === 0) return onClose();
    setSaving(true);
    setError(null);
    const problem = await onSave(edit);
    setSaving(false);
    if (problem) setError(problem);
  }

  return (
    <>
      <h2 id="edit-title">Edit</h2>
      <label className="item-field">
        <span className="item-field-label">Title</span>
        <input
          className="item-input"
          value={draftTitle}
          maxLength={config.maxOwnerTitleChars}
          onChange={(e) => setDraftTitle(e.target.value)}
        />
      </label>
      {fields.map(({ field, label }) => (
        <label key={field} className="item-field">
          <span className="item-field-label">{label}</span>
          <textarea
            className="item-input item-textarea"
            value={texts[field] ?? ''}
            onChange={(e) => setTexts({ ...texts, [field]: e.target.value })}
          />
        </label>
      ))}
      <p className="item-sheet-hint">Changing a text makes Mimmo read the item again.</p>
      {error && (
        <p className="item-sheet-error" role="alert">
          {error}
        </p>
      )}
      <div className="item-sheet-actions">
        <button type="button" className="btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn-primary" disabled={saving} onClick={() => void save()}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </>
  );
}

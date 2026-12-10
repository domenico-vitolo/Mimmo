import { useState } from 'react';
import { config } from '@mimmo/shared/config';
import { GoneCard, NoteQuote, SourceCard } from './SourceCards';
import { useSources, type SourceEntry } from './useSources';

function Loading() {
  return (
    <div className="sources" aria-busy="true" aria-label="Loading sources">
      <span className="skeleton source-skeleton" />
    </div>
  );
}

const keyOf = (id: string, i: number) => `${id}:${i}`;

/** One source: a note quoted in full, a card, or a "Deleted item" placeholder. */
function Entry({ entry, quoteNotes }: { entry: SourceEntry; quoteNotes: boolean }) {
  if (entry === 'missing' || entry === 'error') return <GoneCard reason={entry} />;
  return quoteNotes && entry.item.type === 'note' ? (
    <NoteQuote item={entry.item} content={entry.content} />
  ) : (
    <SourceCard item={entry.item} />
  );
}

const isNote = (e: SourceEntry) => typeof e === 'object' && e.item.type === 'note';

/**
 * Sources under an answer: the first 10, then "Show more" (D7). Notes and other
 * items are grouped, each group where its first source falls in the model's order;
 * deleted items stay in their place as "Deleted item" (D14).
 */
export function Sources({ ids }: { ids: string[] }) {
  const [all, setAll] = useState(false);
  const entries = useSources(ids);
  if (!ids.length) return null;
  if (!entries) return <Loading />;
  const shown = (all ? ids : ids.slice(0, config.sourcesShown)).map((id) => ({
    id,
    entry: entries.get(id) ?? ('error' as const),
  }));
  const notes = shown.filter((s) => isNote(s.entry));
  const others = shown.filter((s) => !isNote(s.entry));
  const groups = [
    { key: 'notes', label: 'Your notes (verbatim)', list: notes },
    { key: 'others', label: 'Sources', list: others },
  ]
    .filter((g) => g.list.length)
    .sort((a, b) => shown.indexOf(a.list[0]!) - shown.indexOf(b.list[0]!));
  const hidden = ids.length - Math.min(ids.length, config.sourcesShown);

  return (
    <div className="sources">
      {groups.map((g) => (
        <section key={g.key} className="sources-group" aria-label={g.label}>
          <h3 className="sources-label">{g.label}</h3>
          {g.list.map((s, i) => (
            <Entry key={keyOf(s.id, i)} entry={s.entry} quoteNotes />
          ))}
        </section>
      ))}
      {!all && hidden > 0 && (
        <button type="button" className="btn-ghost sources-more" onClick={() => setAll(true)}>
          Show more ({hidden})
        </button>
      )}
    </div>
  );
}

/**
 * No match (FR-29, MASTER §3.6): the dimmed "Closest things you have", captioned
 * *Not a direct match*. Every item is a compact card, notes included: these are
 * pointers, not the answer.
 */
export function ClosestSources({ ids }: { ids: string[] }) {
  const entries = useSources(ids);
  if (!ids.length) return null;
  if (!entries) return <Loading />;
  return (
    <section className="sources sources-closest" aria-label="Closest things you have">
      <div>
        <h3 className="sources-label">Closest things you have</h3>
        <p className="sources-hint">Not a direct match</p>
      </div>
      <div className="sources-group">
        {ids.map((id, i) => (
          <Entry key={keyOf(id, i)} entry={entries.get(id) ?? 'error'} quoteNotes={false} />
        ))}
      </div>
    </section>
  );
}

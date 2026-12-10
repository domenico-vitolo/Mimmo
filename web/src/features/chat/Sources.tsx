import { useState } from 'react';
import { Link } from 'react-router';
import { ExternalLink } from 'lucide-react';
import { config } from '@mimmo/shared/config';
import { dayLabel } from '@mimmo/shared/text/savedDate';
import { Thumb } from '../../components/Thumb';
import { TYPE_LABEL } from '../../lib/itemLabels';
import { displayTitle, type Item } from '../../lib/items';
import type { ItemContent } from '@mimmo/shared/types/item';
import { useSources, type SourceEntry } from './useSources';

const dateOf = (item: Item) => (item.createdAt ? dayLabel(item.createdAt.toDate()) : 'Today');

/** A note quoted in full, exactly as written (MASTER §3.6, FR-27). */
function NoteQuote({ item, content }: { item: Item; content: ItemContent | undefined }) {
  const text = [content?.noteText, content?.ownerText].filter(Boolean).join('\n\n');
  return (
    <figure className="quote-card">
      <figcaption className="quote-meta">
        <Link to={`/item/${item.id}`}>Note · {dateOf(item)}</Link>
      </figcaption>
      <blockquote className="quote-text">{text || displayTitle(item)}</blockquote>
    </figure>
  );
}

/** Compact source card opening the item, with a secondary Open original (MASTER §3.6). */
function SourceCard({ item }: { item: Item }) {
  const original = item.sourceUrl ?? item.normalizedUrl;
  return (
    <div className="source-card">
      <Link className="source-card-main" to={`/item/${item.id}`}>
        <Thumb type={item.type} thumb={item.thumb} />
        <span className="source-card-body">
          <span className="source-card-title">{displayTitle(item)}</span>
          <span className="source-card-meta">
            {TYPE_LABEL[item.type]} · {dateOf(item)}
          </span>
        </span>
      </Link>
      {original && (
        <a
          className="source-card-open"
          href={original}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open original: ${displayTitle(item)}`}
        >
          <ExternalLink aria-hidden="true" className="source-card-open-icon" />
        </a>
      )}
    </div>
  );
}

type Loaded = { item: Item; content?: ItemContent };
const loaded = (e: SourceEntry | undefined): e is Loaded => !!e && e !== 'missing';

/**
 * Sources under an answer: the first 10, then "Show more" (D7). Notes and other
 * items are grouped, each group where its first source falls in the model's order.
 * Deleted items are left out here; M8 shows them as "Deleted item".
 */
export function Sources({ ids }: { ids: string[] }) {
  const [all, setAll] = useState(false);
  const entries = useSources(ids);
  if (!ids.length) return null;
  if (!entries) {
    return (
      <div className="sources" aria-busy="true" aria-label="Loading sources">
        <span className="skeleton source-skeleton" />
      </div>
    );
  }
  const shown = (all ? ids : ids.slice(0, config.sourcesShown))
    .map((id) => entries.get(id))
    .filter(loaded);
  const notes = shown.filter((s) => s.item.type === 'note');
  const others = shown.filter((s) => s.item.type !== 'note');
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
          {g.list.map(({ item, content }) =>
            item.type === 'note' ? (
              <NoteQuote key={item.id} item={item} content={content} />
            ) : (
              <SourceCard key={item.id} item={item} />
            ),
          )}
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

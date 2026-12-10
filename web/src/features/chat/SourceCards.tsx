import { Link } from 'react-router';
import { CloudOff, ExternalLink, Trash2 } from 'lucide-react';
import type { ItemContent } from '@mimmo/shared/types/item';
import { dayLabel } from '@mimmo/shared/text/savedDate';
import { Thumb } from '../../components/Thumb';
import { TYPE_LABEL } from '../../lib/itemLabels';
import { displayTitle, type Item } from '../../lib/items';

const dateOf = (item: Item) => (item.createdAt ? dayLabel(item.createdAt.toDate()) : 'Today');

/** A note quoted in full, exactly as written (MASTER §3.6, FR-27). */
export function NoteQuote({ item, content }: { item: Item; content: ItemContent | undefined }) {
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
export function SourceCard({ item }: { item: Item }) {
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

/**
 * A source that can't be shown: deleted since the answer (D14, TDD §5.5), or not
 * readable right now (offline). Not a link: there is nothing to open.
 */
export function GoneCard({ reason }: { reason: 'missing' | 'error' }) {
  const deleted = reason === 'missing';
  const Icon = deleted ? Trash2 : CloudOff;
  return (
    <div className="source-card source-card-gone">
      <span className="source-card-main">
        <span className="source-gone-icon">
          <Icon aria-hidden="true" className="icon" />
        </span>
        <span className="source-card-body">
          <span className="source-card-title">
            {deleted ? 'Deleted item' : 'Couldn’t load this source'}
          </span>
          <span className="source-card-meta">
            {deleted ? 'No longer in your library' : 'Check your connection'}
          </span>
        </span>
      </span>
    </div>
  );
}

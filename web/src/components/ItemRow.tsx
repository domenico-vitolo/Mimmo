import { Link } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { dayLabel } from '@mimmo/shared/text/savedDate';
import { TYPE_LABEL } from '../lib/itemLabels';
import { displayTitle, type Item } from '../lib/items';
import { Thumb } from './Thumb';
import { StatusBadge } from './StatusBadge';
import './ItemRow.css';

/** One item in a rounded list (MASTER §3.1, §3.3): thumbnail or icon, title, "Type · date", status badge, chevron. */
export function ItemRow({ item }: { item: Item }) {
  const date = item.createdAt ? dayLabel(item.createdAt.toDate()) : 'Today';
  return (
    <Link className="item-row" to={`/item/${item.id}`}>
      <Thumb type={item.type} thumb={item.thumb} />
      <span className="item-row-body">
        <span className="item-row-title">{displayTitle(item)}</span>
        <span className="item-row-meta">
          {TYPE_LABEL[item.type]} · {date}
        </span>
        <StatusBadge status={item.status} />
      </span>
      <ChevronRight aria-hidden="true" className="item-row-chev" />
    </Link>
  );
}

/** Placeholder rows while the list loads (MASTER §4). */
export function SkeletonRows({ count }: { count: number }) {
  return (
    <div className="item-list" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="item-row">
          <span className="skeleton skeleton-icon" />
          <span className="item-row-body">
            <span className="skeleton skeleton-line" />
            <span className="skeleton skeleton-line short" />
          </span>
        </div>
      ))}
    </div>
  );
}

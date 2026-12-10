import { ChevronDown } from 'lucide-react';
import { ItemRow } from '../../components/ItemRow';
import type { Item } from '../../lib/items';
import type { SubSection } from './groupLibrary';

interface Props {
  id: string;
  name: string;
  count: number;
  items: Item[];
  subs?: SubSection<Item>[];
  collapsed: boolean;
  onToggle: () => void;
}

/**
 * One Library section (MASTER §3.3): a collapsible header (name, count, chevron, ≥ 44px),
 * the topic's own items, then `Topic / Subtopic` sub-sections.
 */
export function TopicSection({ id, name, count, items, subs = [], collapsed, onToggle }: Props) {
  const bodyId = `lib-section-${id}`;
  return (
    <section className="lib-section">
      <h2 className="lib-topic">
        <button
          type="button"
          className="lib-topic-btn"
          aria-expanded={!collapsed}
          aria-controls={bodyId}
          onClick={onToggle}
        >
          <span className="lib-topic-name">{name}</span>
          <span className="lib-count">{count}</span>
          <ChevronDown aria-hidden="true" className="lib-chev" />
        </button>
      </h2>
      <div id={bodyId} hidden={collapsed}>
        {items.length > 0 && (
          <div className="item-list">
            {items.map((item) => (
              <ItemRow key={item.id} item={item} />
            ))}
          </div>
        )}
        {subs.map((sub) => (
          <div key={sub.topic.id} className="lib-sub">
            <h3 className="lib-sub-head">
              <span className="lib-sub-name">
                <span className="lib-sub-parent">{name} / </span>
                {sub.topic.name}
              </span>
              <span className="lib-count">{sub.items.length}</span>
            </h3>
            <div className="item-list">
              {sub.items.map((item) => (
                <ItemRow key={item.id} item={item} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { SkeletonRows } from '../../components/ItemRow';
import { useItems } from '../../lib/items';
import { useTopics } from '../../lib/topics';
import { filterOf, groupLibrary, type FilterKey } from './groupLibrary';
import { TopicSection } from './TopicSection';
import { TypeFilter } from './TypeFilter';
import { useCollapsed } from './useCollapsed';
import './Library.css';

const UNSORTED = '__unsorted';

/** Library grouped by topic (MASTER §3.3, FR-22/23): filter chips, Not sorted yet, topic sections. */
export function LibraryScreen() {
  const items = useItems();
  const topics = useTopics();
  const [params, setParams] = useSearchParams();
  const filter = filterOf(params.get('type'));
  const [collapsed, toggle] = useCollapsed();

  const setFilter = (key: FilterKey) =>
    setParams(key === 'all' ? {} : { type: key }, { replace: true });

  const view = useMemo(
    () =>
      items.status === 'ready' && topics.status === 'ready'
        ? groupLibrary(items.items, topics.topics, filter)
        : null,
    [items, topics, filter],
  );

  return (
    <section className="page page-wide">
      <h1>Library</h1>
      <TypeFilter value={filter} onChange={setFilter} />
      <div className="library-list">
        {(items.status === 'error' || topics.status === 'error') && (
          <p className="empty">Couldn’t load your items — check your connection.</p>
        )}
        {items.status !== 'error' && topics.status !== 'error' && !view && (
          <SkeletonRows count={5} />
        )}
        {view?.empty === 'library' && (
          <p className="empty">
            Nothing saved yet. <Link to="/?capture">Capture something</Link>
          </p>
        )}
        {view?.empty === 'filter' && <p className="empty">Nothing of this type yet.</p>}
        {view && view.unsorted.length > 0 && (
          <TopicSection
            id={UNSORTED}
            name="Not sorted yet"
            count={view.unsorted.length}
            items={view.unsorted}
            collapsed={collapsed.has(UNSORTED)}
            onToggle={() => toggle(UNSORTED)}
          />
        )}
        {view?.sections.map((s) => (
          <TopicSection
            key={s.topic.id}
            id={s.topic.id}
            name={s.topic.name}
            count={s.count}
            items={s.items}
            subs={s.subs}
            collapsed={collapsed.has(s.topic.id)}
            onToggle={() => toggle(s.topic.id)}
          />
        ))}
      </div>
    </section>
  );
}

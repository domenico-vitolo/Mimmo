import type { ItemType } from '@mimmo/shared/types/item';

/** Type filter chips (MASTER §3.3), with the `?type=` value each one puts in the URL. */
export const FILTERS = [
  { key: 'all', label: 'All', types: null },
  { key: 'notes', label: 'Notes', types: ['note'] },
  // Instagram posts (carousels) sit with reels: both come from Instagram.
  { key: 'reels', label: 'Reels', types: ['instagram_reel', 'instagram_post'] },
  { key: 'tiktoks', label: 'TikToks', types: ['tiktok'] },
  { key: 'youtube', label: 'YouTube', types: ['youtube'] },
  { key: 'pdfs', label: 'PDFs', types: ['pdf'] },
  { key: 'photos', label: 'Photos', types: ['image'] },
  { key: 'links', label: 'Links', types: ['link'] },
] as const satisfies readonly { key: string; label: string; types: readonly ItemType[] | null }[];

export type FilterKey = (typeof FILTERS)[number]['key'];

/** The filter for a `?type=` value; anything unknown means All. */
export function filterOf(value: string | null): FilterKey {
  return FILTERS.find((f) => f.key === value)?.key ?? 'all';
}

/** What grouping needs of an item. `createdAt` null = just saved (counts as newest). */
export interface GroupItem {
  id: string;
  type: ItemType;
  topicIds: string[];
  createdAt: { toMillis(): number } | null;
}

/** What grouping needs of a topic; `lastItemAt` in ms. */
export interface GroupTopic {
  id: string;
  name: string;
  parentId: string | null;
  lastItemAt: number;
}

export interface SubSection<I> {
  topic: GroupTopic;
  items: I[];
}

export interface TopicSection<I> {
  topic: GroupTopic;
  /** Items in the topic itself. */
  items: I[];
  subs: SubSection<I>[];
  /** Distinct items in the topic and its subtopics. */
  count: number;
}

export interface LibraryView<I> {
  /** Items with no (known) topic yet: "Not sorted yet". */
  unsorted: I[];
  sections: TopicSection<I>[];
  /** `library`: nothing saved at all; `filter`: nothing of the chosen type. */
  empty: 'library' | 'filter' | null;
}

const time = (i: GroupItem) => i.createdAt?.toMillis() ?? Number.POSITIVE_INFINITY;
const newestFirst = <I extends GroupItem>(items: I[]) =>
  [...items].sort((a, b) => time(b) - time(a));
const recentFirst = (a: { last: number; name: string }, b: { last: number; name: string }) =>
  b.last - a.last || a.name.localeCompare(b.name);

/**
 * Library grouping (MASTER §3.3, TDD §10.1): "Not sorted yet" for items with no topic,
 * then one section per top-level topic ordered by its latest item, with `Topic / Subtopic`
 * sub-sections. Items newest first, under every one of their topics. A type filter keeps
 * the grouping and hides sections left empty.
 */
export function groupLibrary<I extends GroupItem>(
  items: I[],
  topics: GroupTopic[],
  filter: FilterKey = 'all',
): LibraryView<I> {
  if (items.length === 0) return { unsorted: [], sections: [], empty: 'library' };
  const types = FILTERS.find((f) => f.key === filter)?.types ?? null;
  const shown = newestFirst(
    types ? items.filter((i) => (types as readonly ItemType[]).includes(i.type)) : items,
  );

  const byId = new Map(topics.map((t) => [t.id, t]));
  // A subtopic whose parent is gone is shown as a top-level topic.
  const parentOf = (t: GroupTopic) => (t.parentId ? byId.get(t.parentId) : undefined);

  const direct = new Map<string, I[]>();
  const unsorted: I[] = [];
  for (const item of shown) {
    const known = item.topicIds.filter((id) => byId.has(id));
    if (known.length === 0) unsorted.push(item);
    for (const id of new Set(known)) direct.set(id, [...(direct.get(id) ?? []), item]);
  }

  const sections: (TopicSection<I> & { last: number; name: string })[] = [];
  for (const topic of topics) {
    if (parentOf(topic)) continue;
    const subs = topics
      .filter((t) => t.parentId === topic.id && (direct.get(t.id)?.length ?? 0) > 0)
      .map((t) => ({ topic: t, items: direct.get(t.id)!, last: t.lastItemAt, name: t.name }))
      .sort(recentFirst)
      .map(({ topic: t, items: list }) => ({ topic: t, items: list }));
    const own = direct.get(topic.id) ?? [];
    if (own.length === 0 && subs.length === 0) continue;
    const count = new Set([...own, ...subs.flatMap((s) => s.items)].map((i) => i.id)).size;
    const last = Math.max(topic.lastItemAt, ...subs.map((s) => s.topic.lastItemAt));
    sections.push({ topic, items: own, subs, count, last, name: topic.name });
  }
  sections.sort(recentFirst);

  const empty = shown.length === 0 ? 'filter' : null;
  return {
    unsorted,
    sections: sections.map(({ topic, items: own, subs, count }) => ({
      topic,
      items: own,
      subs,
      count,
    })),
    empty,
  };
}

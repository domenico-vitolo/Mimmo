import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { Item } from '../../lib/items';
import type { SourceEntry } from './useSources';

const entries = new Map<string, SourceEntry>();
vi.mock('./useSources', () => ({ useSources: () => entries }));
vi.mock('../../lib/firebase', () => ({ db: {}, functions: {}, storage: {} }));
vi.mock('../../lib/thumbUrl', () => ({ useThumbUrl: () => undefined, forgetThumb: () => {} }));

const { ClosestSources, Sources } = await import('./Sources');

afterEach(cleanup);

const item = (id: string, over: Partial<Item>): Item =>
  ({
    id,
    type: 'instagram_reel',
    status: 'ready',
    createdAt: null,
    updatedAt: null,
    titleSetByOwner: false,
    entities: [],
    topicIds: [],
    files: [],
    proc: {},
    ...over,
  }) as Item;

const show = (ids: string[]) =>
  render(
    <MemoryRouter>
      <Sources ids={ids} />
    </MemoryRouter>,
  );

describe('Sources', () => {
  it('quotes notes word for word from the database and shows other items as cards', () => {
    entries.clear();
    entries.set('n1', {
      item: item('n1', { type: 'note', title: 'AI title' }),
      content: { noteText: 'Doubt is part of faith.\nExactly as written.' },
    });
    entries.set('r1', {
      item: item('r1', { title: 'Konditoreien', sourceUrl: 'https://www.instagram.com/reel/a/' }),
    });
    entries.set('gone', 'missing');
    const { container } = show(['r1', 'n1', 'gone']);

    expect(container.querySelector('blockquote')?.textContent).toBe(
      'Doubt is part of faith.\nExactly as written.',
    );
    expect(screen.getByText('Konditoreien').closest('a')?.getAttribute('href')).toBe('/item/r1');
    expect(screen.getByLabelText('Open original: Konditoreien').getAttribute('href')).toBe(
      'https://www.instagram.com/reel/a/',
    );
    // the group of the first source comes first
    const labels = [...container.querySelectorAll('h3')].map((h) => h.textContent);
    expect(labels).toEqual(['Sources', 'Your notes (verbatim)']);
    // a deleted item stays in its place, not a link (D14)
    const cards = [...container.querySelectorAll('[aria-label="Sources"] .source-card-title')];
    expect(cards.map((c) => c.textContent)).toEqual(['Konditoreien', 'Deleted item']);
    expect(screen.getByText('Deleted item').closest('a')).toBeNull();
  });

  it('a source that couldn’t be read is not called deleted', () => {
    entries.clear();
    entries.set('x', 'error');
    show(['x']);
    expect(screen.getByText('Couldn’t load this source')).toBeTruthy();
    expect(screen.queryByText('Deleted item')).toBeNull();
  });

  it('no match: "Closest things you have", captioned, every item a compact card', () => {
    entries.clear();
    entries.set('n1', {
      item: item('n1', { type: 'note', title: 'Faith note' }),
      content: { noteText: 'Full note text' },
    });
    entries.set('gone', 'missing');
    const { container } = render(
      <MemoryRouter>
        <ClosestSources ids={['n1', 'gone']} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('region', { name: 'Closest things you have' })).toBeTruthy();
    expect(screen.getByText('Not a direct match')).toBeTruthy();
    expect(screen.getByText('Faith note').closest('a')?.getAttribute('href')).toBe('/item/n1');
    expect(container.querySelector('blockquote')).toBeNull();
    expect(screen.getByText('Deleted item')).toBeTruthy();
  });

  it('shows 10, then "Show more"', () => {
    entries.clear();
    const ids = Array.from({ length: 13 }, (_, i) => `i${i}`);
    for (const id of ids) entries.set(id, { item: item(id, { title: `Item ${id}` }) });
    show(ids);
    expect(screen.queryByText('Item i10')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show more (3)' }));
    expect(screen.getByText('Item i12')).toBeTruthy();
  });
});

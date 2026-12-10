import { BookOpen, FileText, MapPin, ShoppingBag, Tag, User, type LucideIcon } from 'lucide-react';
import type { Entity } from '@mimmo/shared/types/item';

const ICON: Record<Entity['kind'], LucideIcon> = {
  place: MapPin,
  book: BookOpen,
  paper: FileText,
  product: ShoppingBag,
  person: User,
  other: Tag,
};

const KIND: Record<Entity['kind'], string> = {
  place: 'Place',
  book: 'Book',
  paper: 'Paper',
  product: 'Product',
  person: 'Person',
  other: 'Other',
};

/** Entity rows (MASTER §3.5): place + city, book + author, person, product. */
export function EntityList({ entities }: { entities: Entity[] }) {
  if (entities.length === 0) return null;
  return (
    <ul className="item-entities" aria-label="Mentioned in it">
      {entities.map((e, i) => {
        const Icon = ICON[e.kind] ?? Tag;
        return (
          <li key={`${e.kind}-${e.name}-${i}`} className="item-entity">
            <Icon role="img" aria-label={KIND[e.kind] ?? 'Other'} className="item-entity-icon" />
            <span className="item-entity-text">
              <span className="item-entity-name">{e.name}</span>
              {e.details && <span className="item-entity-details">{e.details}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

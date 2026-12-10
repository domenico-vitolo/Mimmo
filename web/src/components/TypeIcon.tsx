import {
  Clapperboard,
  FileText,
  Image,
  Images,
  Link,
  Music2,
  SquarePlay,
  StickyNote,
  type LucideIcon,
} from 'lucide-react';
import type { ItemType } from '@mimmo/shared/types/item';
import './TypeIcon.css';

const ICON: Record<ItemType, LucideIcon> = {
  note: StickyNote,
  instagram_reel: Clapperboard,
  instagram_post: Images,
  tiktok: Music2,
  // lucide 1.x dropped brand icons; SquarePlay stands in for `youtube` (MASTER §1).
  youtube: SquarePlay,
  pdf: FileText,
  image: Image,
  link: Link,
};

/** Item type icon in a 40px tile (MASTER §1 Icons, §3.3 rows). */
export function TypeIcon({ type }: { type: ItemType }) {
  const Icon = ICON[type];
  return (
    <span className="type-icon">
      <Icon aria-hidden="true" className="icon" />
    </span>
  );
}

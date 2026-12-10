import { useState } from 'react';
import type { ItemType } from '@mimmo/shared/types/item';
import { forgetThumb, useThumbUrl } from '../lib/thumbUrl';
import { TypeIcon } from './TypeIcon';
import './Thumb.css';

/**
 * Row thumbnail (MASTER §3.3): the photo, PDF first page or YouTube frame in the
 * 40px tile; the type icon while it loads, when there is none, or if it fails.
 */
export function Thumb({ type, thumb }: { type: ItemType; thumb?: string | undefined }) {
  const url = useThumbUrl(thumb);
  const [failed, setFailed] = useState<string | null>(null);
  if (!url || failed === url) return <TypeIcon type={type} />;
  return (
    <img
      className="thumb"
      src={url}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        setFailed(url);
        forgetThumb(thumb); // a fresh link is looked up next time the row shows
      }}
    />
  );
}

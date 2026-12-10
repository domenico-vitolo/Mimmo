import { ExternalLink, FileText } from 'lucide-react';
import type { ItemFile } from '@mimmo/shared/types/item';
import { useThumbUrl } from '../../lib/thumbUrl';
import type { Item } from '../../lib/items';

function Photo({ file }: { file: ItemFile }) {
  const url = useThumbUrl(file.path);
  if (!url) return <div className="item-photo item-photo-wait" aria-hidden="true" />;
  return (
    <a href={url} target="_blank" rel="noreferrer" aria-label={`Open ${file.name}`}>
      <img
        className="item-photo"
        src={url}
        alt=""
        loading="lazy"
        decoding="async"
        {...(file.width && file.height ? { width: file.width, height: file.height } : {})}
      />
    </a>
  );
}

function Pdf({ file }: { file: ItemFile }) {
  const url = useThumbUrl(file.path);
  const meta = file.pages ? `${file.pages} ${file.pages === 1 ? 'page' : 'pages'}` : 'PDF';
  const body = (
    <>
      <FileText aria-hidden="true" className="item-pdf-icon" />
      <span className="item-pdf-text">
        <span className="item-pdf-name">{file.name}</span>
        <span className="item-pdf-meta">{meta}</span>
      </span>
      <ExternalLink aria-hidden="true" className="item-pdf-open" />
    </>
  );
  return url ? (
    <a className="item-pdf" href={url} target="_blank" rel="noreferrer">
      {body}
    </a>
  ) : (
    <div className="item-pdf">{body}</div>
  );
}

function Cover({ thumb }: { thumb: string }) {
  const url = useThumbUrl(thumb);
  return url ? (
    <img className="item-cover" src={url} alt="" decoding="async" referrerPolicy="no-referrer" />
  ) : null;
}

/**
 * The stored files or thumbnail (MASTER §3.5, FR-25): photos in full, PDFs as rows that
 * open the file (first page above), the YouTube frame. Reels/TikToks have none in v1.
 */
export function ItemMedia({ item }: { item: Item }) {
  const photos = item.files.filter((f) => f.kind === 'image');
  const pdfs = item.files.filter((f) => f.kind === 'pdf');
  const cover = item.thumb && (item.type === 'youtube' || (pdfs.length > 0 && photos.length === 0));
  if (!cover && item.files.length === 0) return null;
  return (
    <div className="item-media">
      {cover && <Cover thumb={item.thumb!} />}
      {photos.map((f) => (
        <Photo key={f.path} file={f} />
      ))}
      {pdfs.map((f) => (
        <Pdf key={f.path} file={f} />
      ))}
    </div>
  );
}

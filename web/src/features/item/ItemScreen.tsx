import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ArrowLeft, ChevronDown, ExternalLink, RotateCw } from 'lucide-react';
import { dayLabel } from '@mimmo/shared/text/savedDate';
import type { ItemContent } from '@mimmo/shared/types/item';
import { SkeletonRows } from '../../components/ItemRow';
import { StatusBadge } from '../../components/StatusBadge';
import { TypeIcon } from '../../components/TypeIcon';
import { useToast } from '../../components/toastContext';
import { deleteItemCall, retryItemCall, updateItemCall } from '../../lib/api';
import { TYPE_LABEL } from '../../lib/itemLabels';
import { displayTitle, type Item } from '../../lib/items';
import { topicLabel, useTopics } from '../../lib/topics';
import { useOwnerUid } from '../auth/useOwnerUid';
import { addContent } from './addContent';
import { DeleteSheet } from './DeleteSheet';
import { EditSheet, type ItemEdit } from './EditSheet';
import { EntityList } from './EntityList';
import { ItemMedia } from './ItemMedia';
import { ItemMenu } from './ItemMenu';
import { NeedsContentBanner } from './NeedsContentBanner';
import { useItem } from './useItem';
import './ItemScreen.css';

const TRY_AGAIN = 'Something went wrong — try again.';
const languages = new Intl.DisplayNames(['en'], { type: 'language' });
const languageName = (code: string) => {
  try {
    return languages.of(code) ?? code;
  } catch {
    return code;
  }
};

/** Reels and TikToks: the owner's text is the transcript, shown once (FR-13). */
const TEXT_IS_TRANSCRIPT = new Set(['instagram_reel', 'tiktok']);

function Body({ item, content }: { item: Item; content: ItemContent }) {
  if (item.type === 'note') {
    return (
      <>
        {content.noteText && <p className="item-text">{content.noteText}</p>}
        {content.ownerText && (
          <>
            <h2 className="item-label">Added later</h2>
            <p className="item-text">{content.ownerText}</p>
          </>
        )}
      </>
    );
  }
  const transcript =
    content.extractedText ?? (TEXT_IS_TRANSCRIPT.has(item.type) ? content.ownerText : undefined);
  const ownText = TEXT_IS_TRANSCRIPT.has(item.type) ? undefined : content.ownerText;
  const link = item.normalizedUrl ?? item.sourceUrl;
  return (
    <>
      {item.summary && <p className="item-summary">{item.summary}</p>}
      <EntityList entities={item.entities ?? []} />
      {ownText && (
        <>
          <h2 className="item-label">Text you saved with it</h2>
          <p className="item-text">{ownText}</p>
        </>
      )}
      {transcript && (
        <details className="item-transcript">
          <summary>
            Transcript / extracted text
            <ChevronDown aria-hidden="true" className="item-transcript-chev" />
          </summary>
          <p className="item-text">{transcript}</p>
        </details>
      )}
      {link && (
        <a className="btn-ghost item-open" href={link} target="_blank" rel="noreferrer">
          <ExternalLink aria-hidden="true" className="item-small-icon" />
          Open original
        </a>
      )}
      <ItemMedia item={item} />
    </>
  );
}

/** Item detail (MASTER §3.5, FR-25): header with `…` menu, meta, topics, body by type. */
export function ItemScreen() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const uid = useOwnerUid();
  const { item, content } = useItem(id);
  const topics = useTopics();
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState('');
  const [sheet, setSheet] = useState<'edit' | 'delete' | null>(null);
  const [deleted, setDeleted] = useState(false);

  const back = () => void (window.history.length > 1 ? navigate(-1) : navigate('/library'));

  const retry = async () => {
    setRetrying(true);
    setRetryError('');
    try {
      const res = await retryItemCall({ itemId: id });
      if (res.data.status === 'error') setRetryError(res.data.message ?? TRY_AGAIN);
    } catch {
      setRetryError(TRY_AGAIN);
    } finally {
      setRetrying(false);
    }
  };

  const saveEdit = async (edit: ItemEdit): Promise<string | null> => {
    try {
      const { data } = await updateItemCall({ itemId: id, ...edit });
      if (data.status === 'error') return data.message ?? TRY_AGAIN;
      setSheet(null);
      toast({
        message: data.reprocessing ? 'Saved — Mimmo is reading it again' : 'Saved',
        tone: 'success',
      });
      return null;
    } catch {
      return TRY_AGAIN;
    }
  };

  const remove = async (): Promise<string | null> => {
    setDeleted(true); // the card vanishes before the call returns; don't say "no longer exists"
    try {
      const { data } = await deleteItemCall({ itemId: id });
      if (data.status === 'error') {
        setDeleted(false);
        return data.message ?? TRY_AGAIN;
      }
      setSheet(null);
      navigate('/library', { replace: true });
      toast({ message: 'Deleted', tone: 'success' });
      return null;
    } catch {
      setDeleted(false);
      return TRY_AGAIN;
    }
  };

  const ready = item && item !== 'missing' ? item : null;
  const allTopics = topics.status === 'ready' ? topics.topics : [];
  const itemTopics = ready
    ? ready.topicIds.flatMap((t) => allTopics.filter((x) => x.id === t))
    : [];
  const meta = ready
    ? [
        TYPE_LABEL[ready.type],
        ready.createdAt ? dayLabel(ready.createdAt.toDate()) : 'Today',
        ...(ready.language ? [languageName(ready.language)] : []),
      ].join(' · ')
    : '';

  return (
    <section className="page">
      <div className="item-bar">
        <button type="button" className="item-icon-btn item-back" aria-label="Back" onClick={back}>
          <ArrowLeft aria-hidden="true" className="icon" />
        </button>
        {ready && content && (
          <ItemMenu onEdit={() => setSheet('edit')} onDelete={() => setSheet('delete')} />
        )}
      </div>

      {item === null && <SkeletonRows count={1} />}
      {item === 'missing' && !deleted && <p className="empty">This item no longer exists.</p>}

      {ready && (
        <>
          <div className="item-head">
            <TypeIcon type={ready.type} />
            <h1 className="item-title">{displayTitle(ready)}</h1>
          </div>
          <p className="item-meta">{meta}</p>
          {itemTopics.length > 0 && (
            <ul className="item-topics" aria-label="Topics">
              {itemTopics.map((t) => (
                <li key={t.id} className="item-topic">
                  {topicLabel(t, allTopics)}
                </li>
              ))}
            </ul>
          )}
          <StatusBadge status={ready.status} />
          {(ready.status === 'failed' || ready.status === 'queued') && ready.proc.lastError && (
            <p className="item-problem">{ready.proc.lastError}</p>
          )}
          {ready.status === 'failed' && (
            <button
              type="button"
              className="btn-ghost item-retry"
              disabled={retrying}
              onClick={() => void retry()}
            >
              <RotateCw aria-hidden="true" className="item-small-icon" />
              Retry
            </button>
          )}
          {retryError && (
            <p className="item-problem" role="alert">
              {retryError}
            </p>
          )}
          {ready.status === 'needs_content' && (
            <NeedsContentBanner
              type={ready.type}
              onSubmit={async (text, files) => {
                const problem = await addContent(uid, id, text, files);
                if (!problem) toast({ message: 'Added — Mimmo is reading it', tone: 'success' });
                return problem;
              }}
            />
          )}
          {content && <Body item={ready} content={content} />}

          <EditSheet
            open={sheet === 'edit'}
            onClose={() => setSheet(null)}
            type={ready.type}
            title={ready.title ?? displayTitle(ready)}
            content={content ?? {}}
            onSave={saveEdit}
          />
          <DeleteSheet
            open={sheet === 'delete'}
            onClose={() => setSheet(null)}
            onConfirm={remove}
          />
        </>
      )}
    </section>
  );
}

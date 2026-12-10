import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { Plus } from 'lucide-react';
import { config } from '@mimmo/shared/config';
import { Wordmark } from '../../components/Wordmark';
import { ItemRow, SkeletonRows } from '../../components/ItemRow';
import { useItems } from '../../lib/items';
import { CaptureSheet } from '../capture/CaptureSheet';
import { HomeAsk } from './HomeAsk';
import './HomeScreen.css';

/**
 * Home (MASTER §3.1): wordmark (phone), heading, ask bar (inline on desktop,
 * pinned at the bottom on phone), Recently saved, Capture card.
 * `/?capture` opens the Capture sheet (TDD §10.1).
 */
export function HomeScreen() {
  const recent = useItems(config.recentItems);
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const openCapture = () => void navigate('/?capture', { state: { pushed: true } });
  const closeCapture = () => {
    // Back if we pushed the sheet ourselves, so the browser's Back button and ours agree.
    if ((location.state as { pushed?: boolean } | null)?.pushed) void navigate(-1);
    else void navigate('/', { replace: true });
  };

  return (
    <section className="page home-page">
      <Wordmark className="home-wordmark" />
      <h1 className="home-heading">What’s on your mind?</h1>
      <HomeAsk />

      <div className="home-section">
        <h2>Recently saved</h2>
        <Link to="/library" className="home-view-all">
          View all →
        </Link>
      </div>
      {recent.status === 'loading' && <SkeletonRows count={config.recentItems} />}
      {recent.status === 'error' && (
        <p className="empty">Couldn’t load your items — check your connection.</p>
      )}
      {recent.status === 'ready' &&
        (recent.items.length ? (
          <div className="item-list">
            {recent.items.map((item) => (
              <ItemRow key={item.id} item={item} />
            ))}
          </div>
        ) : (
          <p className="empty">Nothing saved yet.</p>
        ))}

      <button type="button" className="capture-card" onClick={openCapture}>
        <span className="capture-card-icon">
          <Plus aria-hidden="true" className="icon" />
        </span>
        <span>
          <span className="capture-card-title">Capture something</span>
          <span className="capture-card-text">Write a note, paste a link or upload a file.</span>
        </span>
      </button>

      <CaptureSheet open={params.has('capture')} onClose={closeCapture} />
    </section>
  );
}

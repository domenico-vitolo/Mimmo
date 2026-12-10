import { Link } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { dayLabel } from '@mimmo/shared/text/savedDate';
import { SkeletonRows } from '../../components/ItemRow';
import { useChats } from '../../lib/chats';
import '../../components/ItemRow.css';
import './Chat.css';

/**
 * Chats history (MASTER §3.6): every chat, newest first — first question + date.
 * No "New chat" button: chats start from the Home ask bar.
 */
export function ChatsScreen() {
  const chats = useChats();
  return (
    <section className="page">
      <h1>Chats</h1>
      {chats.status === 'loading' && (
        <div className="chat-list">
          <SkeletonRows count={3} />
        </div>
      )}
      {chats.status === 'error' && (
        <p className="empty">Couldn’t load your chats — check your connection.</p>
      )}
      {chats.status === 'ready' &&
        (chats.data.length ? (
          <div className="item-list chat-list">
            {chats.data.map((c) => (
              <Link key={c.id} className="item-row chat-row" to={`/chat/${c.id}`}>
                <span className="item-row-body">
                  <span className="item-row-title">{c.title}</span>
                  <span className="item-row-meta">
                    {c.updatedAt ? dayLabel(c.updatedAt.toDate()) : 'Today'}
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="item-row-chev" />
              </Link>
            ))}
          </div>
        ) : (
          <p className="empty">No chats yet. Ask something from Home.</p>
        ))}
    </section>
  );
}

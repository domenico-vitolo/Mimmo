import { NavLink, Outlet, useLocation } from 'react-router';
import { House, Library, LogOut, MessageCircle } from 'lucide-react';
import { Wordmark } from '../components/Wordmark';
import { useAuth } from '../features/auth/authContext';
import { ToastProvider } from '../components/Toast';
import { DropZone } from '../features/capture/DropZone';
import { useFirestoreWake } from '../lib/useFirestoreWake';
import './AppLayout.css';

const TABS = [
  { to: '/', label: 'Home', Icon: House, end: true },
  { to: '/library', label: 'Library', Icon: Library, end: false },
  { to: '/chats', label: 'Chats', Icon: MessageCircle, end: false },
] as const;

/** A chat (`/chat/:id`) belongs to the Chats tab. */
const alsoActive = (to: string, path: string) => to === '/chats' && path.startsWith('/chat/');

/** Bottom tab bar on phone, slim left sidebar on desktop (MASTER §2). */
export function AppLayout() {
  const { signOut } = useAuth();
  const { pathname } = useLocation();
  useFirestoreWake();

  return (
    <ToastProvider>
      <div className="app">
        <nav className="nav" aria-label="Main">
          <Wordmark className="nav-brand" size="nav" />
          {TABS.map(({ to, label, Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                isActive || alsoActive(to, pathname) ? 'nav-link active' : 'nav-link'
              }
            >
              <Icon aria-hidden="true" className="icon" />
              {label}
            </NavLink>
          ))}
          <button type="button" className="nav-link nav-signout" onClick={() => void signOut()}>
            <LogOut aria-hidden="true" className="icon" />
            Sign out
          </button>
        </nav>
        <main className="main">
          <Outlet />
        </main>
        <DropZone />
      </div>
    </ToastProvider>
  );
}

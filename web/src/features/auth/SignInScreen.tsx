import { Navigate } from 'react-router';
import { Wordmark } from '../../components/Wordmark';
import { useAuth } from './authContext';
import './SignInScreen.css';

const NOTICES = {
  private: 'This Mimmo is private.',
  failed: 'Sign-in didn’t work — try again.',
} as const;

/** Centred wordmark, tagline and Continue with Google (MASTER §3.7). */
export function SignInScreen() {
  const { state, signIn } = useAuth();

  if (state.status === 'owner') return <Navigate to="/" replace />;

  const notice = state.status === 'signedOut' ? state.notice : null;

  return (
    <main className="signin">
      <Wordmark size="hero" />
      <p className="signin-tagline">Your second brain</p>
      <button
        type="button"
        className="btn-primary signin-button"
        onClick={() => void signIn()}
        disabled={state.status === 'loading'}
      >
        Continue with Google
      </button>
      <p className="signin-notice" role="status" aria-live="polite">
        {notice ? NOTICES[notice] : ''}
      </p>
    </main>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  GoogleAuthProvider,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { auth } from '../../lib/firebase';
import { AuthContext, type AuthNotice, type AuthState } from './authContext';
import { isOwnerUid } from './owner';
import { prefersRedirect } from './signInMethod';

const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

/** Errors that just mean "the person closed the window"; not worth a message. */
const DISMISSED = new Set(['auth/popup-closed-by-user', 'auth/cancelled-popup-request']);

function codeOf(error: unknown): string {
  return typeof error === 'object' && error && 'code' in error ? String(error.code) : '';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const notice = useRef<AuthNotice>(null);

  useEffect(() => {
    // Surfaces errors from a redirect sign-in (installed iPhone app).
    getRedirectResult(auth).catch((error: unknown) => {
      console.error('Redirect sign-in failed', error);
      notice.current = 'failed';
      setState({ status: 'signedOut', notice: 'failed' });
    });

    return onAuthStateChanged(auth, (user) => {
      if (!user) {
        setState({ status: 'signedOut', notice: notice.current });
        return;
      }
      if (isOwnerUid(user.uid)) {
        notice.current = null;
        setState({ status: 'owner', user });
        return;
      }
      // Any other account: "This Mimmo is private." and signed out (TDD §10.2).
      notice.current = 'private';
      void firebaseSignOut(auth);
    });
  }, []);

  const signIn = useCallback(async () => {
    notice.current = null;
    try {
      if (prefersRedirect()) {
        await signInWithRedirect(auth, provider);
        return;
      }
      try {
        await signInWithPopup(auth, provider);
      } catch (error) {
        if (codeOf(error) === 'auth/popup-blocked') {
          await signInWithRedirect(auth, provider);
          return;
        }
        throw error;
      }
    } catch (error) {
      if (DISMISSED.has(codeOf(error))) return;
      console.error('Sign-in failed', error);
      notice.current = 'failed';
      setState({ status: 'signedOut', notice: 'failed' });
    }
  }, []);

  const signOut = useCallback(async () => {
    notice.current = null;
    await firebaseSignOut(auth);
  }, []);

  const value = useMemo(() => ({ state, signIn, signOut }), [state, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

import { createContext, useContext } from 'react';
import type { User } from 'firebase/auth';

export type AuthNotice = 'private' | 'failed' | null;

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut'; notice: AuthNotice }
  | { status: 'owner'; user: User };

export interface AuthApi {
  state: AuthState;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthApi | null>(null);

export function useAuth(): AuthApi {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}

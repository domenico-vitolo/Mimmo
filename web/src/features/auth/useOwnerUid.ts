import { useAuth } from './authContext';

/** The signed-in owner's uid ('' outside the owner-only routes). */
export function useOwnerUid(): string {
  const { state } = useAuth();
  return state.status === 'owner' ? state.user.uid : '';
}

import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../features/auth/authContext';

/** Shows the app only to the signed-in owner; everyone else goes to /signin. */
export function RequireOwner() {
  const { state } = useAuth();
  const location = useLocation();

  if (state.status === 'loading') {
    return <div className="splash" aria-busy="true" aria-label="Loading Mimmo" />;
  }
  if (state.status === 'signedOut') {
    return <Navigate to="/signin" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}

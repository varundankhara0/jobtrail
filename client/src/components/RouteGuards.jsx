import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import { redirectTargetFrom } from '../utils/navigation.js';
import Spinner from './Spinner.jsx';

/** Renders child routes only for logged-in users; others go to /login. */
export function ProtectedRoute() {
  const { user, checking } = useAuth();
  const location = useLocation();

  if (checking) return <Spinner label="Loading your account" fullPage />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return <Outlet />;
}

/**
 * Login and register pages. Once a user is logged in they are sent on, so this
 * also performs the redirect right after a successful login.
 */
export function PublicOnlyRoute() {
  const { user, checking } = useAuth();
  const location = useLocation();

  if (checking) return <Spinner label="Loading" fullPage />;
  if (user) return <Navigate to={redirectTargetFrom(location)} replace />;
  return <Outlet />;
}

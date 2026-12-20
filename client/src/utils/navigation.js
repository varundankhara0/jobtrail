/**
 * Where to go after logging in: the page (with its query string) that
 * ProtectedRoute redirected away from, or the dashboard.
 */
export function redirectTargetFrom(location) {
  const from = location.state?.from;
  return from ? `${from.pathname}${from.search ?? ''}` : '/';
}

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authApi } from '../api/auth.js';
import { setUnauthorizedHandler, tokenStore } from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  // With a stored token we must ask the API who it belongs to before rendering
  // protected pages; without one there is nothing to check.
  const [checking, setChecking] = useState(() => Boolean(tokenStore.get()));

  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  useEffect(() => {
    if (!tokenStore.get()) return undefined;
    const controller = new AbortController();
    authApi
      .me(controller.signal)
      .then(setUser)
      .catch((err) => {
        if (err.name !== 'AbortError') logout();
      })
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    return () => controller.abort();
  }, [logout]);

  const startSession = useCallback(({ user: nextUser, token }) => {
    tokenStore.set(token);
    setUser(nextUser);
  }, []);

  const login = useCallback(
    async (email, password) => startSession(await authApi.login({ email, password })),
    [startSession],
  );

  // Registering only creates the account; the user is logged in once they
  // enter the emailed code (verifyEmail).
  const register = useCallback((details) => authApi.register(details), []);

  const verifyEmail = useCallback(
    async (email, code) => startSession(await authApi.verifyEmail({ email, code })),
    [startSession],
  );

  const value = useMemo(
    () => ({ user, checking, login, register, verifyEmail, logout }),
    [user, checking, login, register, verifyEmail, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}

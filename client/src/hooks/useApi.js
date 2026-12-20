import { useCallback, useEffect, useState } from 'react';

/**
 * Runs `fetcher(signal)` when the component mounts and whenever `deps` change.
 * A newer request aborts the previous one, so a slow old response can never
 * overwrite a newer one.
 */
export function useApi(fetcher, deps) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null }));
    fetcher(controller.signal)
      .then((data) => setState({ data, error: null, loading: false }))
      .catch((error) => {
        if (error.name !== 'AbortError') setState((s) => ({ ...s, error, loading: false }));
      });
    return () => controller.abort();
    // `fetcher` is usually an inline arrow function; the caller lists what it depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, reloadCount]);

  const setData = useCallback((updater) => {
    setState((s) => ({ ...s, data: typeof updater === 'function' ? updater(s.data) : updater }));
  }, []);

  const reload = useCallback(() => setReloadCount((n) => n + 1), []);

  return { ...state, setData, reload };
}

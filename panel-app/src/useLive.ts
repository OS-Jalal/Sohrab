import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, listen } from './api';
import type { State } from './types';

/** The server's state, kept fresh by its live events. */
export function useLive(signedOut: () => void) {
  const [state, setState] = useState<State | null>(null);
  const [offline, setOffline] = useState(false);
  const version = useRef('');
  const load = useCallback(
    async (force: boolean) => {
      try {
        const known = !force && version.current ? `?version=${encodeURIComponent(version.current)}` : '';
        const next = await api<State>('GET', `/api/state${known}`);
        setOffline(false);
        if (next.rules) {
          version.current = next.version;
          setState(next);
        }
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) signedOut();
        else setOffline(true);
      }
    },
    [signedOut],
  );
  useEffect(() => {
    const stop = new AbortController();
    void load(true).then(() => listen(() => void load(false), setOffline, stop.signal));
    // a phone that was asleep asks at once instead of waiting for the next event
    const woke = () => !document.hidden && void load(true);
    document.addEventListener('visibilitychange', woke);
    return () => {
      stop.abort();
      document.removeEventListener('visibilitychange', woke);
    };
  }, [load]);
  const refresh = useCallback(() => void load(true), [load]);
  return { state, offline, refresh };
}

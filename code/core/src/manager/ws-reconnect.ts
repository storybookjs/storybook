export interface WatchForServerRestartOptions {
  url: string;
  onReconnect: () => void;
  fetchFn?: typeof fetch;
  initialDelayMs?: number;
  maxDelayMs?: number;
}

/**
 * Polls the Storybook dev server after a WebSocket disconnect and invokes `onReconnect` once the
 * server responds again, so the manager tab reloads with a fresh WebSocket token and clean
 * open-service state instead of keeping stale pre-restart sync state.
 */
export function watchForServerRestart(options: WatchForServerRestartOptions): () => void {
  const { url, onReconnect, fetchFn = fetch, initialDelayMs = 1000, maxDelayMs = 5000 } = options;

  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let delay = initialDelayMs;

  const schedule = () => {
    if (cancelled) {
      return;
    }
    timer = setTimeout(async () => {
      if (cancelled) {
        return;
      }
      try {
        const res = await fetchFn(url, { method: 'HEAD', cache: 'no-store' });
        if (!cancelled && res.ok) {
          onReconnect();
          return;
        }
      } catch {
        // Server is still down; keep polling with backoff.
      }
      delay = Math.min(delay * 2, maxDelayMs);
      schedule();
    }, delay);
  };

  schedule();

  return () => {
    cancelled = true;
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  };
}

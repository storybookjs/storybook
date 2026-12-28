export interface WatchForServerRestartOptions {
  url: string;
  onReconnect: () => void;
  fetchFn?: typeof fetch;
  intervalMs?: number;
  probeTimeoutMs?: number;
}

/**
 * Polls the Storybook dev server after a WebSocket disconnect and invokes `onReconnect` once the
 * server responds again, so the manager tab reloads with a fresh WebSocket token and clean
 * open-service state instead of keeping stale pre-restart sync state.
 *
 * It polls every second, like Vite's client does for the preview, so the manager and the preview
 * reload at about the same moment.
 */
export function watchForServerRestart({
  url,
  onReconnect,
  fetchFn = fetch,
  intervalMs = 1000,
  probeTimeoutMs = 3000,
}: WatchForServerRestartOptions): void {
  const probe = async () => {
    const controller = new AbortController();
    const abortTimer = setTimeout(() => controller.abort(), probeTimeoutMs);
    try {
      const res = await fetchFn(url, {
        method: 'HEAD',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (res.ok) {
        onReconnect();
        return;
      }
    } catch {
      // Server is still down or the probe timed out; keep polling.
    } finally {
      clearTimeout(abortTimer);
    }
    setTimeout(probe, intervalMs);
  };

  setTimeout(probe, intervalMs);
}

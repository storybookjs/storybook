import type { Provider, WatchProvider } from './provider.ts';

type Listener = { ready: (provider: Provider) => void; fail: (error: unknown) => void };

/** One workspace fixes the provider root and build settings for each set of package entries. */
export function shareWorkspaceProviders(
  watch: WatchProvider,
  report?: (specifier: string, error: unknown) => void
): WatchProvider {
  const builds = new Map<string, ReturnType<typeof start>>();

  function start(options: Parameters<WatchProvider>[0]) {
    const listeners = new Set<Listener>();
    let latest: Provider | undefined;
    let failure: { error: unknown } | undefined;
    const started = watch(
      options,
      (provider) => {
        latest = provider;
        failure = undefined;
        for (const listener of listeners) listener.ready(provider);
      },
      (error) => {
        report?.(options.specifier!, error);
        failure = { error };
        for (const listener of listeners) listener.fail(error);
      }
    ).catch((error) => {
      report?.(options.specifier!, error);
      throw error;
    });
    return {
      started,
      listeners,
      subscribe(listener: Listener) {
        listeners.add(listener);
        // A late subscriber needs the last good build as well as its stale state.
        if (latest) listener.ready(latest);
        if (failure) listener.fail(failure.error);
      },
    };
  }

  return async (options, ready, fail) => {
    if (!options.specifier) return watch(options, ready, fail);
    const key = JSON.stringify([
      options.root,
      options.specifier,
      ...(options.additionalSpecifiers ?? []),
    ]);
    const build = builds.get(key) ?? start(options);
    builds.set(key, build);
    const listener = { ready, fail };
    build.subscribe(listener);
    try {
      const stop = await build.started;
      return async () => {
        if (build.listeners.delete(listener) && !build.listeners.size) {
          builds.delete(key);
          await stop();
        }
      };
    } catch (error) {
      if (builds.get(key) === build) builds.delete(key);
      throw error;
    }
  };
}

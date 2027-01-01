import type {
  ChangeDetectionAdapter,
  FileChangeEvent,
  ModuleResolveConfig,
} from 'storybook/internal/core-server';
import { logger } from 'storybook/internal/node-logger';

import { normalize } from 'pathe';
import type { ViteDevServer } from 'vite';

import { getImportConditions } from './import-conditions.ts';

/**
 * Vite implementation of {@link ChangeDetectionAdapter}.
 *
 * - `getResolveConfig()` snapshots `server.config.resolve.alias`, `server.config.root` and the
 *   conditions Vite matches for an ESM import once at startup. The detector caches the result.
 * - `onFileChange()` subscribes to `server.watcher` (chokidar) and forwards `add`/`change`/`unlink`
 *   events with normalised absolute paths. Other chokidar event names (`addDir`, `unlinkDir`,
 *   `ready`, `raw`, `error`) are intentionally filtered out.
 */
export function createViteChangeDetectionAdapter(server: ViteDevServer): ChangeDetectionAdapter {
  return {
    /**
     * Snapshots the Vite resolver configuration (aliases, conditions, root) once at
     * adapter creation time. If `vite.config.ts` is modified while Storybook is
     * running, this snapshot becomes stale and Storybook must be restarted to pick
     * up the updated aliases.
     *
     * A future improvement would subscribe to Vite's HMR config-reload event and
     * invalidate the resolver cache on config change.
     */
    async getResolveConfig(): Promise<ModuleResolveConfig> {
      logger.debug(
        'Change detection: snapshotting Vite resolve config (restart required if vite.config.ts changes)'
      );
      const resolveOpts = server.config.resolve;
      // Vite normalises `resolve.alias` to its array form (`Array<{find, replacement, ...}>`)
      // before we ever see it. The detector accepts both Record and Array shapes, so we pass
      // the array through unchanged.
      const alias = resolveOpts?.alias as ModuleResolveConfig['alias'];
      const conditions = getImportConditions(server.config);

      return {
        projectRoot: server.config.root,
        alias,
        conditions,
      };
    },

    onFileChange(handler) {
      const FORWARDED_EVENTS = new Set<FileChangeEvent['kind']>(['add', 'change', 'unlink']);
      const isForwardedEvent = (name: string): name is FileChangeEvent['kind'] =>
        FORWARDED_EVENTS.has(name as FileChangeEvent['kind']);

      const onAll = (eventName: string, path: string) => {
        if (!isForwardedEvent(eventName)) {
          return;
        }
        handler({ kind: eventName, path: normalize(path) });
      };
      server.watcher.on('all', onAll);
      return () => {
        server.watcher.off('all', onAll);
      };
    },

    watchFiles(paths) {
      if (paths.length > 0) {
        server.watcher.add([...paths]);
      }
    },
  };
}

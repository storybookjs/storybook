import { basename } from 'node:path';

import type { HmrOptions, ServerOptions, UserConfig } from 'vite';
import { version } from 'vite';

// TODO: Remove once support for Vite < 8 is dropped
const shouldUseRolldownOptions = () => {
  try {
    return Number(version.split('.')[0]) >= 8;
  } catch {
    return false;
  }
};

/**
 * Returns the correct bundler options key based on the installed Vite version. Vite 8 renamed
 * `build.rollupOptions` to `build.rolldownOptions`.
 */
// TODO: Remove once support for Vite < 8 is dropped, and use 'rolldownOptions' directly
export const bundlerOptionsKey = shouldUseRolldownOptions() ? 'rolldownOptions' : 'rollupOptions';

/** Whether the installed Vite reads the dev server's WebSocket options from `server.ws` (8.1+). */
// TODO: Remove once support for Vite < 8.1 is dropped
const supportsServerWs = (viteVersion: string) => {
  const [major = 0, minor = 0] = viteVersion.split('.').map(Number);
  return major > 8 || (major === 8 && minor >= 1);
};

/**
 * Returns the dev server's WebSocket `server` under the key the installed Vite reads. It
 * deliberately takes only the server, so Vite leaves the client port unset and the HMR client
 * uses the page's own port. Vite 8.1 moved it from `server.hmr` to `server.ws`, and warns
 * whenever a `mergeConfig` (as frameworks run in `viteFinal`) assigns it on `server.hmr`.
 */
// TODO: Remove once support for Vite < 8.1 is dropped, and set `server.ws` directly
export function devServerWsOptions(
  options: Pick<HmrOptions, 'server'>,
  viteVersion = version
): Pick<ServerOptions, 'hmr'> {
  return supportsServerWs(viteVersion)
    ? // The Vite < 8.1 types this package builds against only accept `ws: false`
      ({ ws: options } as Pick<ServerOptions, 'hmr'>)
    : { hmr: options };
}

export function ensureRolldownOptions(config: UserConfig) {
  if (!shouldUseRolldownOptions()) {
    return;
  }

  config.build ??= {};
  // @ts-expect-error - rolldownOptions will only exist with Vite 8+
  const rolldown = (config.build.rolldownOptions ??= {});
  const output = (rolldown.output ??= {});
  output.strictExecutionOrder = true;
}

// Headroom under the ~1MB response limit.
const MAX_CHUNK_BYTES = 500 * 1024;
const PREVIEW_CHUNK = /[/\\]preview[/\\]_chunks[/\\]/;

type ChunkOutput = {
  strictExecutionOrder?: boolean;
  codeSplitting?:
    | boolean
    | {
        groups?: Array<{ name: string; maxSize?: number; test?: unknown }>;
      };
  manualChunks?:
    | Record<string, string[]>
    | ((id: string, meta: unknown) => string | null | undefined | void);
};

function eachOutput(config: UserConfig, useRolldown: boolean, fn: (output: ChunkOutput) => void) {
  config.build ??= {};
  const key = useRolldown ? 'rolldownOptions' : 'rollupOptions';
  const build = config.build as Record<
    string,
    { output?: ChunkOutput | ChunkOutput[] } | undefined
  >;
  const options = (build[key] ??= {});
  if (Array.isArray(options.output)) {
    if (options.output.length === 0) {
      options.output.push({});
    }
    for (const output of options.output) {
      fn(output);
    }
    return;
  }
  options.output ??= {};
  fn(options.output);
}

// Vite follows the static chunk imports and merges them into the entry chunk.
export function applyChunkedPreviewRuntime(
  config: UserConfig,
  useRolldown = shouldUseRolldownOptions()
) {
  eachOutput(config, useRolldown, (output) => {
    if (useRolldown) {
      output.strictExecutionOrder = true;
      const splitting = output.codeSplitting;
      const base = splitting && typeof splitting === 'object' ? splitting : {};
      output.codeSplitting = {
        ...base,
        groups: [...(base.groups ?? []), { name: 'sb', maxSize: MAX_CHUNK_BYTES }],
      };
      return;
    }

    if (output.manualChunks && typeof output.manualChunks !== 'function') {
      return;
    }

    const previous = output.manualChunks;
    output.manualChunks = (id, meta) => {
      if (PREVIEW_CHUNK.test(id)) {
        return basename(id, '.js');
      }
      return previous?.(id, meta);
    };
  });
}

import { isAbsolute } from 'pathe';

import type { Plugin } from 'vite';
import tsconfigPaths from 'vite-tsconfig-paths';

const resolving = 'storybook:nextjs:tsconfig-paths';

export function vitePluginTsconfigPaths(root: string, jsConfigPath?: string): Plugin {
  // Let Vite resolve packages before trying the Next.js paths.
  const { enforce, resolveId, ...plugin } = tsconfigPaths({
    root,
    ...(jsConfigPath ? { projects: [jsConfigPath] } : {}),
  });

  return {
    ...plugin,
    resolveId(id, importer, options) {
      // Vite's skipSelf only skips the same id and importer. A "*" mapping creates a
      // new absolute id each time. Stop remapping those paths, but let a redirect
      // to another alias in the same chain resolve normally.
      if (options.custom?.[resolving] && isAbsolute(id)) {
        return;
      }

      return resolveId.call(this, id, importer, {
        ...options,
        custom: { ...options.custom, [resolving]: true },
      });
    },
  };
}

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
      // A "*" mapping can remap an absolute id on every nested this.resolve() call.
      // Vite's skipSelf only skips one instance. Mark this resolution chain so other
      // Storybook copies skip it without disabling unrelated project aliases.
      if (options.custom?.[resolving]) {
        return;
      }

      return resolveId.call(this, id, importer, {
        ...options,
        custom: { ...options.custom, [resolving]: true },
      });
    },
  };
}

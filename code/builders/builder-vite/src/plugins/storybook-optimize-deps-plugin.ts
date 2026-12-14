import { loadPreviewOrConfigFile } from 'storybook/internal/common';
import type { StoryIndexGenerator } from 'storybook/internal/core-server';
import { extractMockCalls, findMockRedirect } from 'storybook/internal/mocking-utils';
import type { Options, PreviewAnnotation } from 'storybook/internal/types';

import { resolve } from 'pathe';
import { isDynamicPattern } from 'tinyglobby';
import { type Plugin, version } from 'vite';

import { getModuleImporter } from '../utils/module-importer.ts';
import { processPreviewAnnotation } from '../utils/process-preview-annotation.ts';
import { getUniqueImportPaths } from '../utils/unique-import-paths.ts';

// Vite 7+ always globs entries; Vite 6 resolves them literally, backslashes included, unless one
// of them is a glob.
export function escapeGlobPath(
  filePath: string,
  viteMajor = Number(version.split('.')[0])
): string {
  return viteMajor >= 7 || isDynamicPattern(filePath)
    ? filePath.replace(/[()[\]{}!*?|+@]/g, '\\$&')
    : filePath;
}

/** Converts extracted sb.mock calls into optimizeDeps include entries for manual **mocks** files. */
export function getMockRedirectIncludeEntries(
  mockCalls: Array<{ redirectPath: string | null }>
): string[] {
  return Array.from(
    new Set(
      mockCalls
        .map((mockCall) => mockCall.redirectPath)
        .filter((redirectPath): redirectPath is string => redirectPath !== null)
        .map((redirectPath) => escapeGlobPath(redirectPath))
    )
  );
}

/** A Vite plugin that configures dependency optimization for Storybook's dev server. */
export function storybookOptimizeDepsPlugin(options: Options): Plugin {
  return {
    name: 'storybook:optimize-deps-plugin',
    async config(config, { command }) {
      // optimizeDeps only applies to the dev server, not production builds
      if (command !== 'serve') {
        return;
      }

      const projectRoot = resolve(options.configDir, '..');

      const [extraOptimizeDeps, previewAnnotations, moduleImporter] = await Promise.all([
        options.presets.apply<string[]>('optimizeViteDeps', []),
        options.presets.apply<PreviewAnnotation[]>('previewAnnotations', [], options),
        getModuleImporter(options),
      ]);

      // Include the user's preview file and all addon/framework/renderer preview annotations
      // as optimizer entries so Vite can discover all transitive CJS dependencies automatically.
      const previewOrConfigFile = loadPreviewOrConfigFile({ configDir: options.configDir });

      const mockRedirectIncludeEntries = previewOrConfigFile
        ? getMockRedirectIncludeEntries(
            extractMockCalls(
              {
                previewConfigPath: previewOrConfigFile,
                coreOptions: { disableTelemetry: true },
                configDir: options.configDir,
              },
              projectRoot,
              findMockRedirect
            )
          )
        : [];

      const previewAnnotationEntries = [...previewAnnotations, previewOrConfigFile]
        .filter((path): path is PreviewAnnotation => path !== undefined)
        .map((path) => processPreviewAnnotation(path, projectRoot));

      return {
        optimizeDeps: {
          // Preview annotation files as entry points for the dep optimizer.
          // Vite will crawl these to discover all transitive CJS dependencies that need
          // pre-bundling, removing the need for a hard-coded include list.
          // Paths are escaped only where Vite would read them as globs (see escapeGlobPath).
          entries: [
            ...(typeof config.optimizeDeps?.entries === 'string'
              ? [config.optimizeDeps.entries]
              : (config.optimizeDeps?.entries ?? [])),
            ...mockRedirectIncludeEntries,
            ...previewAnnotationEntries.map((path) => escapeGlobPath(path)),
            ...(moduleImporter ? [escapeGlobPath(moduleImporter)] : []),
          ],
          // Extra deps explicitly included by Storybook presets (e.g. framework-specific packages).
          include: [...extraOptimizeDeps, ...(config.optimizeDeps?.include ?? [])],
        },
      };
    },
  };
}

// Kept out of the plugins shared with Vitest: its test files are the story files and it makes
// them optimizer entries itself, so the story index would be built for nothing.
export function storybookOptimizeStoryDepsPlugin(options: Options): Plugin {
  return {
    name: 'storybook:optimize-story-deps-plugin',
    async config(_, { command }) {
      if (command !== 'serve') {
        return;
      }

      const storyIndexGenerator =
        await options.presets.apply<StoryIndexGenerator>('storyIndexGenerator');
      const index = await storyIndexGenerator.getIndex();

      return {
        optimizeDeps: {
          entries: getUniqueImportPaths(index).map((path) => escapeGlobPath(path)),
        },
      };
    },
  };
}

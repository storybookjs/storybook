import { realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';

import { storiesMatcher, storyImportPath } from 'storybook/internal/common';
import type { StoryIndexGenerator } from 'storybook/internal/core-server';
import { moduleScopeRegistration } from 'storybook/internal/csf-tools';
import type { Options } from 'storybook/internal/types';

import MagicString from 'magic-string';
import type { Plugin } from 'vite';

export function moduleScopePlugin(options: Options) {
  const stories = options.presets
    .apply<StoryIndexGenerator>('storyIndexGenerator')
    .then(({ specifiers, options: indexOptions }) => {
      // Vite knows a file by its real path, as the index does once its own folder is real too.
      const workingDir = realpathSync.native(indexOptions.workingDir);
      return { workingDir, matches: storiesMatcher(specifiers, workingDir) };
    });

  return {
    name: 'storybook:module-scope-plugin',
    // The types are gone once the file is JavaScript, so every name left in it has a value.
    enforce: 'post',
    transform: {
      filter: { id: /\.[cm]?[jt]sx?$/ },
      async handler(code: string, id: string) {
        const { workingDir, matches } = await stories;
        if (!matches(id)) {
          return undefined;
        }
        const source = await readFile(id, 'utf8').catch(() => undefined);
        const moduleScope =
          source && moduleScopeRegistration(code, source, storyImportPath(workingDir, id), id);
        if (!moduleScope) {
          return undefined;
        }
        const s = new MagicString(code);
        s.append(`\n${moduleScope}`);
        return {
          code: s.toString(),
          // In dev this can be a story's only map; without it Vite serves one showing the transformed code.
          map:
            this.environment.mode === 'dev'
              ? s.generateMap({ hires: true, source: id }).toString()
              : null,
        };
      },
    },
  } satisfies Plugin;
}

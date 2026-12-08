import { readFile } from 'node:fs/promises';

import { storiesMatcher } from 'storybook/internal/common';
import type { StoryIndexGenerator } from 'storybook/internal/core-server';
import { moduleScopeExport } from 'storybook/internal/csf-tools';
import type { Options } from 'storybook/internal/types';

import MagicString from 'magic-string';
import type { Plugin } from 'vite';

export function moduleScopePlugin(options: Options) {
  let isStoryFile: (file: string) => boolean;

  return {
    name: 'storybook:module-scope-plugin',
    // The types are gone once the file is JavaScript, so every name left in it has a value.
    enforce: 'post',
    async buildStart() {
      const { specifiers, options: indexOptions } =
        await options.presets.apply<StoryIndexGenerator>('storyIndexGenerator');
      isStoryFile = storiesMatcher(specifiers, indexOptions.workingDir);
    },
    transform: {
      filter: { id: /\.[cm]?[jt]sx?$/ },
      async handler(code: string, id: string) {
        if (!isStoryFile(id)) {
          return undefined;
        }
        const source = await readFile(id, 'utf8').catch(() => undefined);
        const moduleScope = source && moduleScopeExport(code, source, id);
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

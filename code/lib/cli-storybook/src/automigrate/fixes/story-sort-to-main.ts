import { HandledError } from 'storybook/internal/common';
import {
  type ConfigFile,
  type CsfValue,
  type ESTree,
  loadConfig,
} from 'storybook/internal/csf-tools';

import picocolors from 'picocolors';

import type { Fix } from '../types.ts';

interface StorySortToMainOptions {
  // `undefined` when the preview's storySort cannot move.
  storySort: CsfValue<ESTree.Expression>;
  // Why the preview cannot give up `storySort` safely; the main config then stays untouched too.
  previewProblem?: string;
}

const storySortPath = ['parameters', 'options', 'storySort'];

const fail = (reason: string): never => {
  throw new HandledError(
    `Cannot automigrate storySort: ${reason}. Storybook no longer reads parameters.options.storySort from the preview. Move it to storySorts in the main config manually and remove the preview property.`
  );
};

const firstProblem = (config: ConfigFile) => config.mutationDiagnostics[0]?.message;

const movableStorySort = (preview: ConfigFile): CsfValue<ESTree.Expression> => {
  const expression = preview.get(storySortPath);
  // A method detaches as an anonymous function expression, so requiring a name refuses both.
  if (
    expression?.type === 'ArrowFunctionExpression' ||
    (expression?.type === 'FunctionExpression' && expression.id)
  ) {
    return expression;
  }
  const value = preview.getValue(storySortPath);
  return value !== null && typeof value === 'object' ? value : undefined;
};

export const storySortToMain: Fix<StorySortToMainOptions> = {
  id: 'story-sort-to-main',
  link: 'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#storysort-in-the-preview-replaced-by-storysorts-in-main',

  async check({ files, previewConfigPath }) {
    if (!previewConfigPath) {
      return null;
    }
    const source = await files.read(previewConfigPath);
    if (!source.includes('storySort')) {
      return null;
    }
    const preview = loadConfig(source, previewConfigPath).parse();
    const storySort = movableStorySort(preview);
    // The main config is visited first, so its hook learns here whether the preview edit will fail.
    preview.remove(storySortPath);
    const problem = firstProblem(preview);
    return {
      storySort,
      previewProblem: problem && `${previewConfigPath} cannot be edited: ${problem}`,
    };
  },

  prompt: () =>
    `Move ${picocolors.cyan('parameters.options.storySort')} from preview to ${picocolors.cyan('storySorts')} in main?`,

  transform: ({ result: { storySort, previewProblem } }) => [
    {
      filter: { kind: ['main'] },
      editConfig: (main) => {
        if (previewProblem) {
          fail(previewProblem);
        }
        const existing = main.inspect(['storySorts']);
        if (existing.kind === 'unreadable') {
          fail(existing.diagnostic.message);
        }
        if (existing.kind === 'value') {
          fail('The main config already defines storySorts');
        }
        if (storySort === undefined) {
          fail(
            'storySort must be an inline arrow function or named function expression, or a statically readable object or array'
          );
        }
        main.set(['storySorts'], [storySort]);
        const mainProblem = firstProblem(main);
        if (mainProblem) {
          fail(mainProblem);
        }
      },
    },
    {
      filter: { kind: ['preview'], code: 'storySort' },
      editConfig: (preview) => preview.remove(storySortPath),
    },
  ],
};

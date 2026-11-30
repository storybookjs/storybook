import { HandledError } from 'storybook/internal/common';
import {
  type ConfigFile,
  type CsfValue,
  type ESTree,
  loadConfig,
} from 'storybook/internal/csf-tools';

import { basename, extname } from 'pathe';
import picocolors from 'picocolors';

import type { Fix } from '../types.ts';

interface StorySortToMainOptions {
  // `undefined` when the preview's storySort cannot move.
  storySort: CsfValue<ESTree.Expression>;
  // Why the preview cannot give up `storySort` safely; the main config then stays untouched too.
  previewProblem?: string;
  typeCheckedMove?: { preview: string; main: string };
}

const storySortPath = ['parameters', 'options', 'storySort'];

const fail = (reason: string): never => {
  throw new HandledError(
    `Cannot automigrate storySort: ${reason}. Storybook no longer reads parameters.options.storySort from the preview. Move it to storySorts in the main config manually and remove the preview property.`
  );
};

const firstProblem = (config: ConfigFile) => config.mutationDiagnostics[0]?.message;

const javaScriptExtensions = ['.js', '.jsx', '.mjs', '.cjs'];
const typeScriptExtensions = ['.ts', '.tsx', '.mts', '.cts'];

// A method detaches as an anonymous function expression, so requiring a name refuses both.
const isMovableComparator = (expression: ESTree.Expression | undefined) =>
  expression?.type === 'ArrowFunctionExpression' ||
  (expression?.type === 'FunctionExpression' && !!expression.id);

const movableStorySort = (preview: ConfigFile): CsfValue<ESTree.Expression> => {
  const expression = preview.get(storySortPath);
  if (isMovableComparator(expression)) {
    return expression;
  }
  const value = preview.getValue(storySortPath);
  return value !== null && typeof value === 'object' ? value : undefined;
};

export const storySortToMain: Fix<StorySortToMainOptions> = {
  id: 'story-sort-to-main',
  link: 'https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#storysort-in-the-preview-replaced-by-storysorts-in-main',

  async check({ files, previewConfigPath, mainConfigPath }) {
    if (!previewConfigPath) {
      return null;
    }
    const source = await files.read(previewConfigPath);
    if (!source.includes('storySort')) {
      return null;
    }
    const preview = loadConfig(source, previewConfigPath).parse();
    const storySort = movableStorySort(preview);
    const typeCheckedMove =
      isMovableComparator(preview.get(storySortPath)) &&
      mainConfigPath &&
      javaScriptExtensions.includes(extname(previewConfigPath)) &&
      typeScriptExtensions.includes(extname(mainConfigPath))
        ? { preview: basename(previewConfigPath), main: basename(mainConfigPath) }
        : undefined;
    // The main config is visited first, so its hook learns here whether the preview edit will fail.
    preview.remove(storySortPath);
    const problem = firstProblem(preview);
    return {
      storySort,
      previewProblem: problem && `${previewConfigPath} cannot be edited: ${problem}`,
      typeCheckedMove,
    };
  },

  prompt: (result) => {
    const question = `Move ${picocolors.cyan('parameters.options.storySort')} from preview to ${picocolors.cyan('storySorts')} in main?`;
    const move = result?.typeCheckedMove;
    return move
      ? `${question}\n\nThe storySort function moves from ${move.preview} into ${move.main}, so TypeScript now type-checks it. Its parameters and those of functions inside it may need types.`
      : question;
  },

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

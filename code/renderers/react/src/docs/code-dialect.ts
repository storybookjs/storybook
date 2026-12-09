import type { CodeDialect } from 'storybook/internal/docs-tools/snippets';

import { printHole } from './print-hole.ts';

// How JSX writes a tag. An edit of a story's code prints a value as `printHole` prints one a
// control changed, so the code reads the same whichever of the two wrote it.
export const codeDialect: CodeDialect = {
  grammar: 'jsx',
  attribute: (name) => ({ prop: name }),
  printAttribute: (prop, value) => printHole({ kind: 'attr', arg: prop }, value),
  openAttribute: (prop) => [`${prop}={`, '}'],
  printChildren: (value) => printHole({ kind: 'text', arg: 'children' }, value),
};

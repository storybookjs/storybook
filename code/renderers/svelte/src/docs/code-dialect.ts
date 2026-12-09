import type { CodeDialect } from 'storybook/internal/docs-tools/snippets';

import { printHole } from './print-hole.ts';

// How Svelte markup writes a tag. An edit of a story's code prints a value as `printHole` prints
// one a control changed, so the markup reads the same whichever of the two wrote it.
export const codeDialect: CodeDialect = {
  grammar: 'html',
  components: true,
  code: ['{', '}'],
  attribute: (name) => {
    if (name.startsWith('{')) {
      // `{label}` gives the prop its variable is named as, and `{...props}` no prop of its own.
      const variable = name.slice(1, -1).trim();
      return /^[\w$]+$/.test(variable) ? { prop: variable, alone: variable } : undefined;
    }
    // `bind:value`, `on:click` and `class:active` give no value.
    return name.includes(':') ? { prop: name, holds: 'code' } : { prop: name };
  },
  printAttribute: (prop, value) => printHole({ kind: 'prop', arg: prop }, value),
  openAttribute: (prop) => [`${prop}={`, '}'],
  printChildren: (value) =>
    printHole({ kind: 'fragment', arg: 'children', before: '{', after: '}' }, value),
};

import type { CodeDialect } from 'storybook/internal/docs-tools/snippets';

import { printHole } from './print-hole.ts';

// Vue's own `camelize`, so the manager, which bundles this dialect, does not bundle `vue`.
const camelize = (name: string) =>
  name.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());

// A prop under the name its component declares it with, which a template may write with hyphens.
// What Vue passes on as an attribute keeps its hyphens.
const propName = (name: string) => (/^(?:aria|data)-/.test(name) ? name : camelize(name));

// How a Vue template writes a tag. An edit of a story's code prints a value as `printHole` prints
// one a control changed, so the template reads the same whichever of the two wrote it.
export const codeDialect: CodeDialect = {
  grammar: 'html',
  components: true,
  code: ['{{', '}}'],
  attribute: (name) => {
    const bound = /^(?::|v-bind:)([\w-]+)$/.exec(name);
    if (bound) {
      // `:count` alone binds the variable of its name.
      const prop = propName(bound[1]);
      return { prop, holds: 'expression', alone: prop };
    }
    // `v-bind="props"` gives every prop of an object, and none under a name of its own.
    if (name === 'v-bind') {
      return undefined;
    }
    return /^(?:[:@#]|v-)/.test(name) ? { prop: name, holds: 'code' } : { prop: propName(name) };
  },
  printAttribute: (prop, value) => printHole({ kind: 'attr', arg: prop }, value),
  printChildren: (value) => printHole({ kind: 'text', arg: 'default', slot: true }, value),
};

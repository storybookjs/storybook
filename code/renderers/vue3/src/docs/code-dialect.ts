import type { CodeDialect } from 'storybook/internal/docs-tools/snippets';

import { printHole } from './print-hole.ts';

// Vue's own `camelize` and `capitalize`, so the manager, which bundles this dialect, does not
// bundle `vue`.
const camelize = (name: string) =>
  name.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());
const capitalize = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

// A tag of HTML, such as `button`, which Vue draws as that element and never as a component. The
// browser knows them all; without one, any tag may name a component.
const isHtml = (tag: string) =>
  /^[a-z][a-z\d]*$/.test(tag) &&
  typeof document !== 'undefined' &&
  !(document.createElement(tag) instanceof HTMLUnknownElement);

// A prop under the name its component declares it with, which a template may write with hyphens.
// What Vue passes on as an attribute keeps its hyphens.
const propName = (name: string) => (/^(?:aria|data)-/.test(name) ? name : camelize(name));

// How a Vue template writes a tag. An edit of a story's code prints a value as `printHole` prints
// one a control changed, so the template reads the same whichever of the two wrote it.
export const codeDialect: CodeDialect = {
  grammar: 'html',
  components: true,
  code: ['{{', '}}'],
  content: 'default',
  // The names Vue tries, in its order, to find the component a tag names.
  names: (tag) => (isHtml(tag) ? [] : [tag, camelize(tag), capitalize(camelize(tag))]),
  attribute: (name) => {
    const bound = /^(?::|v-bind:)([\w-]+)$/.exec(name);
    if (bound) {
      // `:count` alone binds the variable of its name.
      const prop = propName(bound[1]);
      return { prop, holds: 'expression', alone: prop };
    }
    // A listener under the name of its event, as the component's events are named.
    const event = /^(?:@|v-on:)([\w:-]+)(?:\.[\w.]+)?$/.exec(name);
    if (event) {
      return { prop: camelize(event[1]), holds: 'code' };
    }
    const model = /^v-model(?::([\w-]+))?(?:\.[\w.]+)?$/.exec(name);
    if (model) {
      return { prop: model[1] ? propName(model[1]) : 'modelValue', holds: 'code' };
    }
    // `v-bind="props"` gives every prop of an object, and none under a name of its own.
    if (name === 'v-bind') {
      return undefined;
    }
    return /^(?:[:@#]|v-)/.test(name) ? { prop: name, holds: 'code' } : { prop: propName(name) };
  },
  printAttribute: (prop, value) => printHole({ kind: 'attr', arg: prop }, value),
  openAttribute: (prop, holds) => [`${holds === 'event' ? '@' : ':'}${prop}="`, '"'],
  printChildren: (value) => printHole({ kind: 'text', arg: 'default', slot: true }, value),
};

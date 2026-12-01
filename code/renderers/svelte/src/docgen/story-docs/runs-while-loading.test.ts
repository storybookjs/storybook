// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { SourceEditor, isVisiblyChanged } from 'storybook/internal/csf-tools';

import { runsWhileLoading } from './runs-while-loading.ts';

const changedWhileLoading = (code: string, calledElsewhere?: ReadonlySet<string>) => {
  const editor = new SourceEditor(code, 'entry.ts');
  editor.parentOf(editor.program);
  const binding = editor.scopes.program.bindings.get('count')!;
  return isVisiblyChanged(binding, { editor, filePath: 'entry.ts' }, (reference) =>
    runsWhileLoading(reference, editor, calledElsewhere)
  );
};

describe('runsWhileLoading', () => {
  it.each([
    ['a change the script makes', `let count = 0;\ncount += 1;`],
    [
      'a change a function the script calls makes',
      `let count = 0;\nfunction init() { count = 2; }\ninit();`,
    ],
    [
      'a change two calls deep',
      `let count = 0;\nfunction bump() { count = 5; }\nfunction init() { bump(); }\ninit();`,
    ],
    [
      'a change a callback the script runs makes',
      `let count = 0;\n[1].forEach(() => { count = 2; });`,
    ],
    [
      'a change a function handed to forEach makes',
      `let count = 0;\nfunction add() { count += 1; }\n['a'].forEach(add);`,
    ],
    [
      'a change Storybook makes before render',
      `let count = 0;\nfunction setup() { count = 2; }\nexport default { beforeEach: setup };`,
    ],
    [
      'a change a before-render arrow calls',
      `let count = 0;\nfunction reset() { count = 5; }\nexport default { beforeEach: () => { reset(); } };`,
    ],
    [
      'a change behind a type assertion',
      `let count = 0;\nconst bump = (() => { count += 1; }) as () => void;\nbump();`,
    ],
    [
      'a change a returned function makes',
      `let count = 0;\nfunction make() { return () => { count += 1; }; }\nmake()();`,
    ],
    [
      'a change a nested function handed to a call makes',
      `let count = 0;\nfunction setup() { const bump = () => { count += 1; }; untrack(bump); }\nsetup();`,
    ],
    [
      'a change a function called through call makes',
      `let count = 0;\nfunction bump() { count += 1; }\nbump.call(null);`,
    ],
    ['a store update', `const count = writable(0);\ncount.update((n) => n + 1);`],
    [
      'a change through an alias it calls',
      `let count = 0;\nfunction bump() { count = 5; }\nconst run = bump;\nrun();`,
    ],
    [
      'a change an object method makes',
      `let count = 0;\nconst api = { bump() { count = 5; } };\napi.bump();`,
    ],
    [
      'a change a function bound and called makes',
      `let count = 0;\nfunction bump() { count = 5; }\nbump.bind(null)();`,
    ],
    [
      'a change a function a ternary picks makes',
      `let count = 0;\nfunction bump() { count = 5; }\n(flag ? bump : noop)();`,
    ],
    [
      'a change a function an array holds makes',
      `let count = 0;\nfunction bump() { count = 5; }\n[bump].forEach((f) => f());`,
    ],
    ['a change an IIFE makes', `let count = 0;\n(() => { count = 5; })();`],
    [
      'a change a class constructor makes',
      `let count = 0;\nclass Box { constructor() { count = 5; } }\nnew Box();`,
    ],
    ['a change beforeUpdate makes', `let count = 0;\nbeforeUpdate(() => { count = 5; });`],
    [
      'a change a story handler the file calls itself makes',
      `let count = 0;\nexport const Default = { args: { onclick: () => { count = 5; } } };\nDefault.args.onclick();`,
    ],
    [
      'a change a before-render hook of a shared object makes',
      `let count = 0;\nconst hooks = { reset: () => { count = 5; } };\nexport default { beforeEach: hooks.reset };`,
    ],
    [
      'a change a render of a shared object makes',
      `let count = 0;\nconst views = { main: () => { count = 5; } };\nexport const Default = { render: views.main };`,
    ],
    ['a change $effect.pre makes', `let count = 0;\n$effect.pre(() => { count = 5; });`],
    [
      "a change the story file's own fn makes",
      `let count = 0;\nfunction fn(cb) { cb(); return cb; }\nconst onclick = fn(() => { count = 5; });`,
    ],
  ])('counts %s', (_what, code) => {
    expect(changedWhileLoading(code)).toBe(true);
  });

  it.each([
    [
      'a change only an event handler makes',
      `let count = 0;\nfunction increment() { count += 1; }`,
    ],
    ['a change onMount makes', `let count = 0;\nonMount(() => { count = 2; });`],
    [
      'a change a callback inside onMount makes',
      `let count = 0;\nonMount(() => { [1].forEach((n) => { count += n; }); });`,
    ],
    [
      'a change a function handed to forEach inside onMount makes',
      `let count = 0;\nfunction add() { count += 1; }\nonMount(() => { [1].forEach(add); });`,
    ],
    [
      'a change a spied function makes',
      `let count = 0;\nfunction inc() { count += 1; }\nconst onclick = fn(inc);`,
    ],
    [
      'a change a handler in defineMeta args makes',
      `let count = 0;\nconst { Story } = defineMeta({ args: { onclick: () => count++ } });`,
    ],
    [
      'a change a handler of a meta the file exports by name makes',
      `let count = 0;\nconst meta = { args: { onclick: () => { count = 5; } } };\nexport default meta;`,
    ],
    [
      'a change a handler of a story exported by specifier makes',
      `let count = 0;\nconst Default = { args: { onclick: () => { count = 5; } } };\nexport { Default };`,
    ],
    [
      'a change a handler in an exported story makes',
      `let count = 0;\nexport const Default = { args: { onclick: () => { count += 1; } } };`,
    ],
    [
      'a change a play function makes',
      `let count = 0;\nexport default { play: () => { count = 2; } } satisfies Meta;`,
    ],
    [
      'a change an imported onMount makes',
      `import { onMount } from 'svelte';\nlet count = 0;\nonMount(() => { count = 2; });`,
    ],
    [
      'a change a listener makes',
      `let count = 0;\nwindow.addEventListener('resize', () => { count = 2; });`,
    ],
    [
      'a change only an export names',
      `let count = 0;\nfunction bump() { count = 5; }\nexport { bump };`,
    ],
  ])('leaves out %s', (_what, code) => {
    expect(changedWhileLoading(code)).toBe(false);
  });

  it('counts a change a function another script calls makes', () => {
    const code = `let count = 0;\nfunction init() { count = 5; }`;
    expect(changedWhileLoading(code)).toBe(false);
    expect(changedWhileLoading(code, new Set(['init']))).toBe(true);
  });
});

// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { SourceEditor, isVisiblyChanged } from 'storybook/internal/csf-tools';

import { type Elsewhere, NOWHERE, runsWhileLoading } from './runs-while-loading.ts';

const changedWhileLoading = (code: string, elsewhere: Partial<Elsewhere> = {}) => {
  const editor = new SourceEditor(code, 'entry.ts');
  const binding = editor.scopes.program.bindings.get('count')!;
  return isVisiblyChanged(binding, { editor, filePath: 'entry.ts' }, (reference) =>
    runsWhileLoading(reference, editor, { ...NOWHERE, ...elsewhere })
  );
};

const ON_MOUNT = "import { onMount } from 'svelte';\n";
const FN = "import { fn } from 'storybook/test';\n";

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
    [
      'a change onMount from another module makes',
      `import { onMount } from './hooks';\nlet count = 0;\nonMount(() => { count = 2; });`,
    ],
    ['a change a spy called at once makes', `${FN}let count = 0;\nfn(() => { count = 2; })();`],
    [
      'a change a spy called while loading makes',
      `${FN}let count = 0;\nconst spy = fn(() => { count = 2; });\nspy();`,
    ],
    [
      'a change a spy handed to forEach makes',
      `${FN}let count = 0;\nconst s = fn(() => { count = 2; });\n[1].forEach(s);`,
    ],
    [
      'a change a spy an object holds makes',
      `${FN}let count = 0;\nconst m = { a: fn(() => { count = 2; }) };\nm.a();`,
    ],
    [
      'a change an implementation of a spy called while loading makes',
      `${FN}let count = 0;\nconst handle = fn().mockImplementation(() => { count = 2; });\nhandle();`,
    ],
    [
      'a change an implementation of a spy the file declares makes',
      `let count = 0;\nconst fn = () => () => {};\nconst handle = fn().mockImplementation(() => { count = 2; });`,
    ],
    [
      'a change an implementation of a named spy called while loading makes',
      `${FN}let count = 0;\nconst handle = fn();\nhandle.mockImplementation(() => { count = 2; });\n[1].forEach(handle);`,
    ],
    [
      'a change an implementation of a reassigned spy makes',
      `${FN}let count = 0;\nlet handle = fn();\nhandle = other;\nhandle.mockImplementation(() => { count = 2; });`,
    ],
    [
      'a change an implementation of vi.spyOn makes',
      `import { vi } from 'vitest';\nlet count = 0;\nvi.spyOn(console, 'log').mockImplementation(() => { count = 2; });`,
    ],
    [
      'a change a cleared spy called while loading makes',
      `${FN}let count = 0;\nconst s = fn(() => { count = 2; }).mockClear();\ns();`,
    ],
    [
      'a change an implementation read back and called makes',
      `${FN}let count = 0;\nconst s = fn();\ns.mockImplementation(() => { count = 2; });\ns.getMockImplementation()();`,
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
    ['a change onMount makes', `${ON_MOUNT}let count = 0;\nonMount(() => { count = 2; });`],
    [
      'a change a callback inside onMount makes',
      `${ON_MOUNT}let count = 0;\nonMount(() => { [1].forEach((n) => { count += n; }); });`,
    ],
    [
      'a change a function handed to forEach inside onMount makes',
      `${ON_MOUNT}let count = 0;\nfunction add() { count += 1; }\nonMount(() => { [1].forEach(add); });`,
    ],
    [
      'a change a spied function makes',
      `${FN}let count = 0;\nfunction inc() { count += 1; }\nconst onclick = fn(inc);`,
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
      'a change a named spy a story holds makes',
      `${FN}let count = 0;\nexport const A = { args: { onClick: fn(() => { count++; }).mockName('c') } };`,
    ],
    [
      'a change a spy the file only clears and checks makes',
      `${FN}let count = 0;\nconst s = fn(() => { count++; });\ns.mockClear();\nexpect(s).toHaveBeenCalled();\nconst n = s.mock.calls.length;`,
    ],
    [
      'a change an implementation of a spy nothing calls makes',
      `${FN}let count = 0;\nconst handle = fn().mockName('h').mockImplementation(() => { count++; });`,
    ],
    [
      'a change an implementation given to a named spy makes',
      `${FN}let count = 0;\nconst handle = fn();\nhandle.mockImplementationOnce(() => { count++; });`,
    ],
    [
      'a change a spy dropped once named makes',
      `${FN}let count = 0;\nfn(() => { count++; }).mockName('x');`,
    ],
    [
      'a change a spy assigned and never called makes',
      `${FN}let count = 0;\nlet s;\ns = fn(() => { count++; });`,
    ],
    [
      'a change an alias nothing calls makes',
      `let count = 0;\nfunction bump() { count++; }\nconst handle = bump;`,
    ],
    [
      'a change an onMount of a namespace import makes',
      `import * as svelte from 'svelte';\nlet count = 0;\nsvelte.onMount(() => { count = 2; });`,
    ],
    [
      'a change an onMount imported under another name makes',
      `import { onMount as mount } from 'svelte';\nlet count = 0;\nmount(() => { count = 2; });`,
    ],
    ['a change a global timer makes', `let count = 0;\nsetTimeout(() => { count = 2; });`],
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
    expect(changedWhileLoading(code, { calls: new Set(['init']) })).toBe(true);
  });

  it('counts a change a function of another script, named like a timer, makes', () => {
    const code = `let count = 0;\nsetTimeout(() => { count = 5; });`;
    expect(changedWhileLoading(code, { declares: new Set(['setTimeout']) })).toBe(true);
  });

  it('keeps a function given to a keeper another script imports', () => {
    const code = `let count = 0;\nonMount(() => { count = 5; });`;
    const imports = (importId: string) =>
      new Map([['onMount', { importId, importName: 'onMount' }]]);
    expect(changedWhileLoading(code, { imports: imports('svelte') })).toBe(false);
    expect(changedWhileLoading(code, { imports: imports('./hooks') })).toBe(true);
  });
});

import type { Options } from 'storybook/internal/types';

import { SourceMap } from 'node:module';

import { expect, it, vi } from 'vitest';

import MagicString from 'magic-string';
import { type Plugin, parseAst } from 'vite';

vi.mock('storybook/internal/preview/globals', { spy: true });

import {
  ensurePreviewRuntimePrecedesGlobals,
  rewriteImport,
  storybookExternalGlobalsPlugin,
} from './storybook-external-globals-plugin.ts';

const packageName = '@storybook/package';
const globals = { [packageName]: '_STORYBOOK_PACKAGE_' };

const cases = [
  {
    globals,
    packageName,
    input: `import { Rain, Jour as Day, Nuit as Night, Sun } from "${packageName}"`,
    output: `const { Rain, Jour: Day, Nuit: Night, Sun } = ${globals[packageName]}`,
  },
  {
    globals,
    packageName,
    input: `import {
      Rain,
      Jour as Day,
      Nuit as Night,
      Sun
    } from "${packageName}"`,
    output: `const {
      Rain,
      Jour: Day,
      Nuit: Night,
      Sun
    } = ${globals[packageName]}`,
  },
  {
    globals,
    packageName,
    input: `import * as Foo from "${packageName}"`,
    output: `const Foo = ${globals[packageName]}`,
  },
  {
    globals,
    packageName,
    input: `import Foo from "${packageName}"`,
    output: `const {default: Foo} = ${globals[packageName]}`,
  },
  {
    globals,
    packageName,
    input: `import {} from "${packageName}"`,
    output: `void ${globals[packageName]}`,
  },
  {
    globals,
    packageName,
    input: `import {} from "${packageName}";`,
    output: `void ${globals[packageName]};`,
  },
  {
    globals,
    packageName,
    input: `import '${packageName}';`,
    output: `void ${globals[packageName]};`,
  },
  {
    globals,
    packageName,
    input: `import{Rain,Jour as Day,Nuit as Night,Sun}from'${packageName}'`,
    output: `const {Rain,Jour: Day,Nuit: Night,Sun} =${globals[packageName]}`,
  },
  {
    globals,
    packageName,
    input: `const { Afternoon } = await import('${packageName}')`,
    output: `const { Afternoon } = ${globals[packageName]}`,
  },
];

const optimizedChunk = `
var require_client_logger = __commonJS({
  "node_modules/.cache/sb-vite-plugin-externals/client-logger.js"(exports, module) {
    module.exports = __STORYBOOK_MODULE_CLIENT_LOGGER__;
  }
});
var import_client_logger = __toESM(require_client_logger(), 1);
`;

const transform = async (mode: 'dev' | 'build', code: string, id: string) => {
  const options = { presets: { apply: async () => undefined } } as unknown as Options;
  const { transform: hook } = (await storybookExternalGlobalsPlugin(options)) as Plugin;
  const { filter, handler } = hook as Extract<typeof hook, { handler: unknown }>;
  const { include } = filter!.code as { include: string[] };

  return include.some((pattern) => code.includes(pattern))
    ? handler.call(
        { environment: { mode }, parse: parseAst } as ThisParameterType<typeof handler>,
        code,
        id
      )
    : undefined;
};

it('calls preview setup in a dev module that reads a global through an inlined alias', async () => {
  const result = await transform('dev', optimizedChunk, '/proj/node_modules/.vite/deps/chunk.js');
  const code = typeof result === 'string' ? result : result?.code;

  expect(code?.indexOf('__sbInitializePreviewGlobals();')).toBeLessThan(
    code!.indexOf('__STORYBOOK_MODULE_CLIENT_LOGGER__')
  );
  expect(code).toContain(optimizedChunk);
});

it('leaves a module that only reads a global unchanged in builds', async () => {
  await expect(transform('build', optimizedChunk, '/proj/src/chunk.js')).resolves.toBeUndefined();
});

it('calls preview setup before a rewritten global', () => {
  const src = new MagicString('const { Channel } = __STORYBOOK_MODULE_CHANNELS__;');
  ensurePreviewRuntimePrecedesGlobals(src, '/proj/src/preview.ts');
  const code = src.toString();

  expect(code).toContain('dist/preview/runtime.js');
  expect(code.indexOf('__sbInitializePreviewGlobals();')).toBeLessThan(
    code.indexOf('__STORYBOOK_MODULE_CHANNELS__')
  );
});

it.each([
  '/pkg/dist/preview/_chunks/runtime-abc.js',
  'C:\\pkg\\dist\\preview\\_chunks\\runtime-abc.js?v=1',
])('does not import the runtime from the bundled preview runtime %s', (id) => {
  const src = new MagicString('const { Channel } = __STORYBOOK_MODULE_CHANNELS__;');
  ensurePreviewRuntimePrecedesGlobals(src, id);

  expect(src.hasChanged()).toBe(false);
});

it('maps rewritten code back to the original source', async () => {
  const code = "import { fn } from 'storybook/test';\nexport const value = fn;";
  const result = (await transform('dev', code, '/src/Button.stories.js')) as {
    code: string;
    map: string;
  };
  const lines = result.code.split('\n');
  const line = lines.findIndex((text) => text.includes('export const value'));

  expect(
    new SourceMap(JSON.parse(result.map)).findOrigin(line + 1, lines[line].indexOf('value') + 1)
  ).toEqual({ fileName: '/src/Button.stories.js', lineNumber: 2, columnNumber: 14 });
});

it.each([
  ["export { fn } from 'storybook/test';", { fn: 'fn' }],
  ["export { fn as spy, expect } from 'storybook/test';", { spy: 'fn', expect: 'expect' }],
  [
    "export {\n  fn, // a, b\n  /* } */ expect as verify,\n} from 'storybook/test';",
    { fn: 'fn', verify: 'expect' },
  ],
  ["export { default } from 'storybook/test';", { default: 'test' }],
  ["export { fn as default } from 'storybook/test';", { default: 'fn' }],
  ["export { fn as 'a-b' } from 'storybook/test';", { 'a-b': 'fn' }],
  [
    "export * as test from 'storybook/test';",
    { test: { default: 'test', fn: 'fn', expect: 'expect' } },
  ],
  [
    "import { fn } from 'storybook/test';\nexport const used = fn;\nexport { fn } from 'storybook/test';\nexport { expect } from 'storybook/test';",
    { used: 'fn', fn: 'fn', expect: 'expect' },
  ],
])('re-exports from the global: %s', async (code, expected) => {
  vi.stubGlobal('__STORYBOOK_MODULE_TEST__', { default: 'test', fn: 'fn', expect: 'expect' });
  // The bundled preview runtime id skips the runtime import, which a data URL cannot resolve.
  const result = (await transform('build', code, '/pkg/dist/preview/shim.js')) as { code: string };

  expect({
    ...(await import(/* @vite-ignore */ `data:text/javascript,${encodeURIComponent(result.code)}`)),
  }).toEqual(expected);
});

it('asks for named re-exports when a module re-exports everything from a global', async () => {
  await expect(
    transform('build', "export * from 'storybook/test';", '/proj/src/shim.js')
  ).rejects.toThrow('Re-export the names you need instead.');
});

it.each([
  "import { fn } from 'storybook/test';\nexport const Primary = () => <button>Hi</button>;",
  "export { type Mock, fn } from 'storybook/test';",
])('leaves code it cannot parse to the plugins that report syntax errors: %s', async (code) => {
  await expect(transform('dev', code, '/src/Button.stories.js')).resolves.toBeUndefined();
});

it('rewriteImport', () => {
  cases.forEach(({ input, output, globals: caseGlobals, packageName: casePackage }) => {
    expect(rewriteImport(input, caseGlobals, casePackage)).toStrictEqual(output);
  });
});

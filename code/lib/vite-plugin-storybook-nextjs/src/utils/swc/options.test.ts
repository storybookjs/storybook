import { expect, it } from 'vitest';

import { loadBindings, transform } from 'next/dist/build/swc/index.js';

import { getBaseSWCOptions } from './options.ts';

it('preserves modern import attribute syntax in SWC output', async () => {
  const filename = 'example.tsx';
  const options = getBaseSWCOptions({
    filename,
    development: true,
    hasReactRefresh: false,
    globalWindow: true,
    esm: true,
    compiler: undefined,
    swcPlugins: undefined,
    jsConfig: {},
  });

  await loadBindings();
  const { code } = await transform(
    'import data from "./data.json" with { type: "json" }; export default data;',
    { ...options, filename }
  );

  expect(code).toMatch(/from "\.\/data\.json" with\s*\{\s*type: "json"/);
});

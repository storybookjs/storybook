import { loadBindings, transform } from 'next/dist/build/swc/index.js';
import { beforeAll, describe, expect, it } from 'vitest';

import { getBaseSWCOptions } from './options.ts';

describe('Next.js SWC import attributes', () => {
  beforeAll(async () => {
    await loadBindings();
  });

  it.each(['development', 'production'])(
    'preserves standard import attributes in %s',
    async (mode) => {
      const filename = '/src/Component.tsx';
      const options = getBaseSWCOptions({
        filename,
        development: mode === 'development',
        hasReactRefresh: false,
        globalWindow: true,
        esm: true,
        compiler: undefined,
        swcPlugins: undefined,
        jsConfig: { compilerOptions: {} },
      });

      const result = await transform(
        'import data from "./data.json" with { type: "json" }; export const value = data;',
        { ...options, filename }
      );

      expect(result.code).toMatch(/with\s*\{\s*type:\s*["']json["']\s*\}/);
      expect(result.code).not.toMatch(/assert\s*\{/);
    }
  );
});

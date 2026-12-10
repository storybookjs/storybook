import { describe, expect, it } from 'vitest';

import type { Options } from 'storybook/internal/types';

import { getModuleImporter } from './module-importer.ts';

const optionsWith = (moduleImporter?: unknown) =>
  ({ presets: { apply: async () => moduleImporter } }) as unknown as Options;

describe('getModuleImporter', () => {
  it('normalizes an absolute path, and is undefined without the preset', async () => {
    expect(await getModuleImporter(optionsWith('C:\\project\\importer.js'))).toBe(
      'C:/project/importer.js'
    );
    expect(await getModuleImporter(optionsWith())).toBeUndefined();
  });

  it.each(['./importer.js', 'my-framework/importer', 'file:///project/importer.js', 42])(
    'rejects %s, which is not an absolute path',
    async (moduleImporter) => {
      await expect(getModuleImporter(optionsWith(moduleImporter))).rejects.toThrow(
        `must be an absolute path, received: ${typeof moduleImporter === 'string' ? `'${moduleImporter}'` : moduleImporter}`
      );
    }
  );
});

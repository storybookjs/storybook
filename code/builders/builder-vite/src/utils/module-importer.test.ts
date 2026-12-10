import { describe, expect, it } from 'vitest';

import { getPresets } from 'storybook/internal/common';
import type { Options } from 'storybook/internal/types';

import { getModuleImporter } from './module-importer.ts';

const optionsWith = (moduleImporter?: unknown) =>
  ({
    presets: { apply: async (_name: string, initial: unknown) => moduleImporter ?? initial },
  }) as unknown as Options;

describe('getModuleImporter', () => {
  it('normalizes a Windows path', async () => {
    expect(await getModuleImporter(optionsWith('C:\\project\\importer.js'))).toBe(
      'C:/project/importer.js'
    );
  });

  it.each([
    ['a relative path', './importer.js'],
    ['a package specifier', 'my-framework/importer'],
    ['a URL', 'file:///project/importer.js'],
    ['a value that is not a string', ['/project/importer.js']],
  ])('rejects %s', async (_name, moduleImporter) => {
    await expect(getModuleImporter(optionsWith(moduleImporter))).rejects.toThrow(
      'must be an absolute path'
    );
  });

  it('shows the value it received', async () => {
    await expect(
      getModuleImporter(optionsWith({ importer: '/project/importer.js' }))
    ).rejects.toThrow("received: { importer: '/project/importer.js' }");
  });

  it('is undefined without the preset', async () => {
    expect(await getModuleImporter(optionsWith())).toBeUndefined();
  });

  it('takes the importer of the last preset that sets it', async () => {
    // The framework's preset, then the main config, in the order Storybook loads them
    const presets = await getPresets(
      [
        { type: 'virtual', name: 'framework', internal_moduleImporter: '/framework/importer.js' },
        { type: 'virtual', name: 'main', internal_moduleImporter: '/project/importer.js' },
      ] as any,
      { isCritical: true } as any
    );

    expect(await getModuleImporter({ presets } as unknown as Options)).toBe('/project/importer.js');
  });
});

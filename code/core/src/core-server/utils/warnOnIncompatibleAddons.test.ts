import { stripVTControlCharacters } from 'node:util';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { JsPackageManager } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';

import { getIncompatibleStorybookPackages } from '../../../../lib/cli-storybook/src/doctor/getIncompatibleStorybookPackages.ts';
import { warnOnIncompatibleAddons } from './warnOnIncompatibleAddons.ts';

vi.mock('storybook/internal/node-logger', { spy: true });
vi.mock('../../../../lib/cli-storybook/src/doctor/getIncompatibleStorybookPackages.ts', {
  spy: true,
});

const packageManager = {} as JsPackageManager;

beforeEach(() => {
  vi.mocked(logger.warn).mockImplementation(() => {});
  vi.mocked(getIncompatibleStorybookPackages).mockResolvedValue([]);
});

describe('warnOnIncompatibleAddons', () => {
  describe('with an incompatible addon', () => {
    beforeEach(() => {
      vi.mocked(getIncompatibleStorybookPackages).mockResolvedValue([
        {
          packageName: 'storybook-addon-tag-badges',
          packageVersion: '3.1.0',
          packageStorybookVersion: '^10.0.0',
          homepage: 'https://github.com/example/tag-badges',
          hasIncompatibleDependencies: true,
        },
        { packageName: 'compatible-addon', hasIncompatibleDependencies: false },
      ]);
    });

    it('warns once, in the same words as storybook doctor', async () => {
      await warnOnIncompatibleAddons('11.0.0', packageManager);

      expect(logger.warn).toHaveBeenCalledOnce();
      expect(stripVTControlCharacters(vi.mocked(logger.warn).mock.calls[0][0] as string))
        .toMatchInlineSnapshot(`
          "These packages need attention:

          storybook-addon-tag-badges
            - 3.1.0 requires Storybook ^10.0.0, which excludes 11.0.0
            Homepage: https://github.com/example/tag-badges

          - Update the incompatible packages, or ask their maintainers about compatibility: https://github.com/storybookjs/storybook/issues/36283"
        `);
    });
  });

  describe('with only compatible addons', () => {
    beforeEach(() => {
      vi.mocked(getIncompatibleStorybookPackages).mockResolvedValue([
        { packageName: 'compatible-addon', hasIncompatibleDependencies: false },
      ]);
    });

    it('stays silent', async () => {
      await warnOnIncompatibleAddons('11.0.0', packageManager);

      expect(logger.warn).not.toHaveBeenCalled();
    });
  });
});

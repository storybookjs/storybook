import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { JsPackageManager } from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';

import { warnOnIncompatibleAddons } from './warnOnIncompatibleAddons.ts';

vi.mock('storybook/internal/node-logger', () => ({ logger: { warn: vi.fn() } }));

// Issue 37881: the removed test runner must still be named at `storybook dev` startup.
const packageManagerWith = (dependencies: Record<string, string>) =>
  ({
    getAllDependencies: () => dependencies,
    getModulePackageJSON: async (name: string) => ({
      name,
      version: '0.24.5',
      // Peer range as published by @storybook/test-runner@0.24.5 (npm view)
      peerDependencies: {
        storybook:
          '^0.0.0-0 || ^10.0.0 || ^10.0.0-0 || ^10.1.0-0 || ^10.2.0-0 || ^10.3.0-0 || ^10.4.0-0 || ^10.5.0-0 || ^10.6.0-0 || ^11.0.0-0',
      },
    }),
  }) as unknown as JsPackageManager;

describe('warnOnIncompatibleAddons', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('warns that the test runner support was removed on Storybook 11', async () => {
    await warnOnIncompatibleAddons(
      '11.0.0-rc.3',
      packageManagerWith({ storybook: '^11.0.0-rc.3', '@storybook/test-runner': '0.24.5' })
    );

    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('@storybook/test-runner is incompatible with Storybook 11+.')
    );
  });

  it('stays silent about the test runner on Storybook 10', async () => {
    await warnOnIncompatibleAddons(
      '10.6.0',
      packageManagerWith({ storybook: '^10.6.0', '@storybook/test-runner': '0.24.5' })
    );

    expect(logger.warn).not.toHaveBeenCalled();
  });
});

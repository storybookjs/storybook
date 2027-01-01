import * as fsp from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { StorybookConfigRaw } from 'storybook/internal/types';

import { fs as memfsFs, vol } from 'memfs';

import { checkFix } from '../helpers/fix-test-utils.ts';
import { makePackageManager } from '../helpers/testing-helpers.ts';
import type { CheckOptions } from '../types.ts';
import { allFixes } from './index.ts';
import { rnEntryPointSwapping } from './rn-entry-point-swapping.ts';

vi.mock('node:fs/promises', { spy: true });

const reactNative = { dependencies: { '@storybook/react-native': '^11.0.0' } };
const packageManager = makePackageManager(reactNative);
const inProject = (file: string) =>
  resolve(dirname(packageManager.primaryPackageJson.packageJsonPath), file);
const inAppMetroConfig = `
  const { getDefaultConfig } = require('expo/metro-config');
  const { withStorybook } = require('@storybook/react-native/metro/withStorybook');
  module.exports = withStorybook(getDefaultConfig(__dirname));
`;

const check = (overrides: Partial<Omit<CheckOptions, 'files'>> = {}) =>
  checkFix(rnEntryPointSwapping, {
    packageManager,
    configDir: inProject('.rnstorybook'),
    mainConfigPath: inProject('.rnstorybook/main.ts'),
    mainConfig: { stories: [] } as StorybookConfigRaw,
    storybookVersion: '11.0.0',
    storiesPaths: [],
    ...overrides,
  });

describe('rn-entry-point-swapping', () => {
  beforeEach(() => {
    vol.reset();
    vi.mocked(fsp.readFile).mockImplementation(memfsFs.promises.readFile as typeof fsp.readFile);
  });

  it('is registered and says that the move is manual', () => {
    expect(allFixes).toContain(rnEntryPointSwapping);
    expect(rnEntryPointSwapping.prompt()).toContain('entry-point swapping');
    expect(rnEntryPointSwapping.prompt()).toContain('This is not automigrated.');
  });

  it.each([
    ['metro.config.js', '@storybook/react-native/metro/withStorybook'],
    ['metro.config.cjs', '@storybook/react-native/metro/withStorybook'],
    ['metro.config.ts', '@storybook/react-native/metro/withStorybookConfig'],
  ])('notifies when %s wraps the Metro config with %s', async (file, specifier) => {
    vol.fromJSON({ [inProject(file)]: `module.exports = require('${specifier}')({});` });
    await expect(check()).resolves.toEqual({});
  });

  it('finds the Metro config in the project root when the config directory is nested', async () => {
    vol.fromJSON({ [inProject('metro.config.js')]: inAppMetroConfig });
    await expect(check({ configDir: inProject('src/.rnstorybook') })).resolves.toEqual({});
  });

  it('checks only the first Metro config when there is more than one', async () => {
    vol.fromJSON({
      [inProject('metro.config.ts')]: 'export default {};',
      [inProject('metro.config.js')]: inAppMetroConfig,
    });
    await expect(check()).resolves.toBeNull();
  });

  it('stays quiet when @storybook/react-native is not a dependency', async () => {
    vol.fromJSON({ [inProject('metro.config.js')]: inAppMetroConfig });
    await expect(
      check({ packageManager: makePackageManager({ dependencies: {} }) })
    ).resolves.toBeNull();
  });

  it('stays quiet when the project has no Metro config', async () => {
    await expect(check()).resolves.toBeNull();
  });

  it('stays quiet when the Metro config uses the entry-point swapping wrapper', async () => {
    vol.fromJSON({
      [inProject('metro.config.js')]: `
        const { withStorybook } = require('@storybook/react-native/withStorybook');
        module.exports = withStorybook(require('expo/metro-config').getDefaultConfig(__dirname));
      `,
    });
    await expect(check()).resolves.toBeNull();
  });

  it('stays quiet when the Metro config cannot be read', async () => {
    vol.fromJSON({ [inProject('metro.config.js/index.js')]: inAppMetroConfig });
    await expect(check()).resolves.toBeNull();
  });
});

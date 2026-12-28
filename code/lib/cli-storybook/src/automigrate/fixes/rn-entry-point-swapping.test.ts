import * as fs from 'node:fs';
import * as fsp from 'node:fs/promises';
import { resolve } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { StorybookConfigRaw } from 'storybook/internal/types';

import { fs as memfsFs, vol } from 'memfs';

import { checkFix } from '../helpers/fix-test-utils.ts';
import { makePackageManager } from '../helpers/testing-helpers.ts';
import type { CheckOptions } from '../types.ts';
import { allFixes } from './index.ts';
import { rnEntryPointSwapping } from './rn-entry-point-swapping.ts';

vi.mock('node:fs', { spy: true });
vi.mock('node:fs/promises', { spy: true });

const reactNative = { dependencies: { '@storybook/react-native': '^11.0.0' } };
const inAppMetroConfig = `
  const { getDefaultConfig } = require('expo/metro-config');
  const { withStorybook } = require('@storybook/react-native/metro/withStorybook');
  module.exports = withStorybook(getDefaultConfig(__dirname));
`;

const check = (overrides: Partial<Omit<CheckOptions, 'files'>> = {}) =>
  checkFix(rnEntryPointSwapping, {
    packageManager: makePackageManager(reactNative),
    configDir: resolve('.rnstorybook'),
    mainConfigPath: resolve('.rnstorybook/main.ts'),
    mainConfig: { stories: [] } as StorybookConfigRaw,
    storybookVersion: '11.0.0',
    storiesPaths: [],
    ...overrides,
  });

describe('rn-entry-point-swapping', () => {
  beforeEach(() => {
    vol.reset();
    vi.mocked(fs.existsSync).mockImplementation(memfsFs.existsSync as typeof fs.existsSync);
    vi.mocked(fsp.readFile).mockImplementation(memfsFs.promises.readFile as typeof fsp.readFile);
  });

  it('is a notification that links to the entry-point swapping guide', () => {
    expect(allFixes).toContain(rnEntryPointSwapping);
    expect(rnEntryPointSwapping.promptType).toBe('notification');
    expect(rnEntryPointSwapping.link).toBe(
      'https://storybookjs.github.io/react-native/docs/intro/getting-started/migrating-to-entry-point-swapping'
    );
    expect(rnEntryPointSwapping.prompt()).toContain('entry-point swapping');
    expect(rnEntryPointSwapping.prompt()).toContain('This is not automigrated.');
  });

  it.each([
    ['metro.config.js', '@storybook/react-native/metro/withStorybook'],
    ['metro.config.cjs', '@storybook/react-native/metro/withStorybook'],
    ['metro.config.ts', '@storybook/react-native/metro/withStorybookConfig'],
  ])('notifies when %s wraps the Metro config with %s', async (file, specifier) => {
    vol.fromJSON({ [resolve(file)]: `module.exports = require('${specifier}')({});` });
    await expect(check()).resolves.toEqual({});
  });

  it('finds the Metro config next to a relative config directory', async () => {
    vol.fromJSON({ [resolve('metro.config.js')]: inAppMetroConfig });
    await expect(check({ configDir: '.rnstorybook' })).resolves.toEqual({});
  });

  it('stays quiet when @storybook/react-native is not a dependency', async () => {
    vol.fromJSON({ [resolve('metro.config.js')]: inAppMetroConfig });
    await expect(
      check({ packageManager: makePackageManager({ dependencies: {} }) })
    ).resolves.toBeNull();
  });

  it('stays quiet when the project has no Metro config', async () => {
    await expect(check()).resolves.toBeNull();
  });

  it('stays quiet when the Metro config uses the entry-point swapping wrapper', async () => {
    vol.fromJSON({
      [resolve('metro.config.js')]: `
        const { withStorybook } = require('@storybook/react-native/withStorybook');
        module.exports = withStorybook(require('expo/metro-config').getDefaultConfig(__dirname));
      `,
    });
    await expect(check()).resolves.toBeNull();
  });

  it('stays quiet when there is no config directory', async () => {
    vol.fromJSON({ [resolve('metro.config.js')]: inAppMetroConfig });
    await expect(check({ configDir: undefined })).resolves.toBeNull();
  });

  it('stays quiet when the Metro config cannot be read', async () => {
    vol.fromJSON({ [resolve('metro.config.js/index.js')]: inAppMetroConfig });
    await expect(check()).resolves.toBeNull();
  });
});

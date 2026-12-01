import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { once } from 'storybook/internal/node-logger';
import { MainFileMissingError } from 'storybook/internal/server-errors';

import { fs, vol } from 'memfs';

import { validateConfigurationFiles } from './validate-configuration-files.ts';

vi.mock('node:fs', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });

const CONFIG_DIR = resolve('/project/.storybook');

describe('validateConfigurationFiles', () => {
  beforeEach(() => {
    vol.reset();
    vi.mocked(existsSync).mockImplementation(fs.existsSync as typeof existsSync);
    vi.mocked(once.warn).mockImplementation(() => {});
  });

  it('accepts a config dir with one main file', async () => {
    vol.fromJSON({ [`${CONFIG_DIR}/main.ts`]: '', [`${CONFIG_DIR}/preview.ts`]: '' });

    await expect(validateConfigurationFiles(CONFIG_DIR)).resolves.toBeUndefined();
    expect(once.warn).not.toHaveBeenCalled();
  });

  it('warns when the config dir has more than one main file', async () => {
    vol.fromJSON({ [`${CONFIG_DIR}/main.ts`]: '', [`${CONFIG_DIR}/main.js`]: '' });

    await validateConfigurationFiles(CONFIG_DIR);

    expect(once.warn).toHaveBeenCalledWith(expect.stringContaining('Multiple main files'));
  });

  it('throws when no file is named main with a supported extension', async () => {
    vol.fromJSON({ [`${CONFIG_DIR}/main.ts.bak`]: '', [`${CONFIG_DIR}/main.test.ts`]: '' });

    await expect(validateConfigurationFiles(CONFIG_DIR)).rejects.toThrow(MainFileMissingError);
  });

  it('accepts a config dir whose path contains glob characters', async () => {
    const dir = resolve('/work/app[1]/.storybook');
    vol.fromJSON({ [`${dir}/main.ts`]: '' });

    await expect(validateConfigurationFiles(dir)).resolves.toBeUndefined();
  });

  it('throws when the config dir does not exist', async () => {
    await expect(validateConfigurationFiles(CONFIG_DIR)).rejects.toThrow(MainFileMissingError);
  });
});

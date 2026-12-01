import {
  InvalidConfigLoaderError,
  MainFileEvaluationError,
  NativeConfigLoaderError,
} from 'storybook/internal/server-errors';

import { describe, expect, it, vi } from 'vitest';

import { importModule } from '../../shared/utils/module.ts';
import { loadMainConfig } from './load-main-config.ts';

vi.mock('./validate-configuration-files.ts', () => ({ validateConfigurationFiles: vi.fn() }));
vi.mock('./interpret-files.ts', () => ({ getInterpretedFile: () => '/p/.storybook/main.ts' }));

describe('loadMainConfig', () => {
  it.each([
    [
      'NativeConfigLoaderError',
      new NativeConfigLoaderError({
        reason: 'Node.js cannot run `.tsx` files natively.',
        certain: true,
        env: 'STORYBOOK_MAIN_CONFIG_LOADER',
      }),
    ],
    [
      'InvalidConfigLoaderError',
      new InvalidConfigLoaderError({
        value: 'esbuild',
        env: 'STORYBOOK_MAIN_CONFIG_LOADER',
        loaders: ['transform', 'native'],
      }),
    ],
  ])('passes a %s through unwrapped, as it already names the way out', async (_name, error) => {
    vi.mocked(importModule).mockRejectedValueOnce(error);

    await expect(loadMainConfig({ configDir: '/p/.storybook' })).rejects.toBe(error);
  });

  it('wraps any other error in a MainFileEvaluationError', async () => {
    vi.mocked(importModule).mockRejectedValueOnce(new Error('boom'));

    await expect(loadMainConfig({ configDir: '/p/.storybook' })).rejects.toBeInstanceOf(
      MainFileEvaluationError
    );
  });
});

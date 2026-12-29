import { resolve } from 'node:path';

import { defineConfig, mergeConfig } from 'vitest/config';

import { vitestCommonConfig } from '../../vitest.shared.ts';

export default mergeConfig(
  vitestCommonConfig,
  defineConfig({
    resolve: {
      alias: {
        // Resolve unbuilt workspace packages from source.
        '@storybook/builder-webpack5': resolve(
          __dirname,
          '../../builders/builder-webpack5/src/index.ts'
        ),
        'storybook/internal/common': resolve(__dirname, '../../core/src/common/index.ts'),
      },
    },
  })
);

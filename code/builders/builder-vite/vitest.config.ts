import { defineConfig, mergeConfig } from 'vitest/config';

import { generatedCodePlugin } from './src/test-utils.ts';
import { vitestCommonConfig } from '../../vitest.shared.ts';

export default mergeConfig(
  vitestCommonConfig,
  defineConfig({
    plugins: [generatedCodePlugin()],
  })
);

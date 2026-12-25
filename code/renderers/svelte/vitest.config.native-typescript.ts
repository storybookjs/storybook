import { defineConfig, mergeConfig } from 'vitest/config';

import { vitestCommonConfig } from '../../vitest.shared.ts';

export default mergeConfig(
  vitestCommonConfig,
  defineConfig({
    test: {
      name: 'svelte-native-typescript',
      include: ['src/docgen/component-docgen/component-meta/**/*.test.ts'],
      env: { STORYBOOK_DOCGEN_TS_API: 'native' },
    },
  })
);

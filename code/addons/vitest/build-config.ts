import type { BuildEntries } from '../../../scripts/build/utils/entry-utils.ts';

const config: BuildEntries = {
  entries: {
    browser: [
      {
        exportEntries: ['.'],
        entryPoint: './src/index.ts',
      },
      {
        exportEntries: ['./manager'],
        entryPoint: './src/manager.tsx',
        dts: false,
      },
      {
        exportEntries: ['./internal/setup-file'],
        entryPoint: './src/vitest-plugin/setup-file.ts',
        dts: false,
      },
      {
        exportEntries: ['./internal/setup-file.browser.4'],
        entryPoint: './src/vitest-plugin/setup-file.browser.4.ts',
        dts: false,
      },
      {
        exportEntries: ['./internal/setup-file-with-project-annotations'],
        entryPoint: './src/vitest-plugin/setup-file-with-project-annotations.ts',
        external: ['virtual:/@storybook/builder-vite/project-annotations.js'],
        dts: false,
      },
      {
        exportEntries: ['./internal/setup-file-browser'],
        entryPoint: './src/vitest-plugin/setup-file-browser.ts',
        external: ['virtual:/@storybook/builder-vite/project-annotations.js'],
        dts: false,
      },
      {
        exportEntries: ['./internal/stubs/core-preview-annotations'],
        entryPoint: './src/vitest-plugin/stubs/core-preview-annotations.ts',
        dts: false,
      },
      {
        exportEntries: ['./internal/stubs/empty-module'],
        entryPoint: './src/vitest-plugin/stubs/empty-module.ts',
        dts: false,
      },
      {
        exportEntries: ['./internal/stubs/instrumenter'],
        entryPoint: './src/vitest-plugin/stubs/instrumenter.ts',
        dts: false,
      },
      {
        exportEntries: ['./internal/stubs/load-testing-library'],
        entryPoint: './src/vitest-plugin/stubs/load-testing-library.ts',
        dts: false,
      },
      {
        exportEntries: ['./internal/stubs/storybook-test'],
        entryPoint: './src/vitest-plugin/stubs/storybook-test.ts',
        dts: false,
      },
      {
        exportEntries: ['./internal/test-utils'],
        entryPoint: './src/vitest-plugin/test-utils.ts',
        dts: false,
      },
    ],
    node: [
      {
        exportEntries: ['./constants'],
        entryPoint: './src/constants.ts',
      },
      {
        exportEntries: ['./preset'],
        entryPoint: './src/preset.ts',
        dts: false,
      },
      {
        exportEntries: ['./internal/global-setup'],
        entryPoint: './src/vitest-plugin/global-setup.ts',
        dts: false,
      },
      {
        exportEntries: ['./vitest'],
        entryPoint: './src/node/vitest.ts',
        dts: false,
      },
      {
        exportEntries: ['./postinstall'],
        entryPoint: './src/postinstall.ts',
        dts: false,
      },
      {
        exportEntries: ['./vitest-plugin'],
        entryPoint: './src/vitest-plugin/index.ts',
      },
      {
        exportEntries: ['./internal/coverage-reporter'],
        entryPoint: './src/node/coverage-reporter.ts',
        dts: false,
      },
    ],
  },
};

export default config;

/**
 * Keys of the overrides Storybook maintains in pnpm-workspace.yaml, as opposed to the overrides an
 * ecosystem CI runner injects there. These are NOT copied to the sandbox package.json.
 *
 * existing-resolutions.test.ts checks that this set stays in sync with pnpm-workspace.yaml.
 */
export const EXISTING_RESOLUTIONS = new Set([
  '@angular/build>vite',
  '@angular/build>vitest',
  '@babel/runtime',
  '@babel/traverse',
  '@babel/types',
  '@playwright/test',
  '@storybook/addon-docs>react-dom',
  '@testing-library/jest-dom',
  '@testing-library/user-event@^14.6.8',
  '@types/babel__traverse',
  '@types/node',
  '@types/react',
  '@typescript-eslint/types',
  'aria-query@5.3.0',
  'caniuse-lite',
  'dom-accessibility-api@^0.5.14',
  'dom-accessibility-api@^0.5.9',
  'esbuild',
  'playwright',
  'playwright-core',
  'polka@1.0.0-next.28>@polka/url',
  'react',
  'react-aria',
  'react-joyride>type-fest',
  'react-stately',
  'rxjs',
  'typescript',
  'valibot',
  'vite-plus',
  'vitest>happy-dom',
]);

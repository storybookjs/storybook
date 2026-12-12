import { resolve } from 'node:path';

import { expect, it } from 'vitest';

import { ESLint } from 'eslint';

it('inherits the built legacy csf rules and adds the strict rules', async () => {
  // ESLint loads the built plugin from dist/index.js, so compile eslint-plugin before running this test.
  const options = {
    cwd: resolve(import.meta.dirname, '..'),
    useEslintrc: false,
  };
  const storyPath = 'Example.stories.js';

  const csfConfig = await new ESLint({
    ...options,
    overrideConfig: { extends: ['plugin:storybook/csf'] },
  }).calculateConfigForFile(storyPath);

  const strictConfig = await new ESLint({
    ...options,
    overrideConfig: { extends: ['plugin:storybook/csf-strict'] },
  }).calculateConfigForFile(storyPath);

  // The fact that Plugin csf is included in Plugin csf-strict
  expect(strictConfig.rules).toMatchObject(csfConfig.rules);

  // It must contain the rules for Plugins csf and csf-strict, respectively
  expect(strictConfig.rules).toMatchObject({
    'storybook/no-stories-of': ['error'],
    'storybook/no-title-property-in-meta': ['error'],
  });
});

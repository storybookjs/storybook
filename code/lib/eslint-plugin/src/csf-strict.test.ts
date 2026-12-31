import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

import { expect, it } from 'vitest';

it('inherits the built legacy csf rules and adds the strict rules', () => {
  // Run ESLint in Node, outside Vitest's source export condition, against the compiled plugin.
  const cwd = resolve(import.meta.dirname, '..');
  const { status, stderr, stdout } = spawnSync(
    process.execPath,
    [
      '--input-type=commonjs',
      '-e',
      `
        const assert = require('node:assert/strict');
        const { ESLint } = require('eslint');
        assert.equal(require.resolve('eslint-plugin-storybook'), require('node:path').join(process.cwd(), 'dist', 'index.js'));
        const options = { cwd: process.cwd(), useEslintrc: false };
        const config = (name, file) => new ESLint({
          ...options, overrideConfig: { extends: ['plugin:storybook/' + name] },
        }).calculateConfigForFile(file);
        (async () => {
          const csf = await config('csf', 'Example.stories.js');
          const strict = await config('csf-strict', 'Example.stories.js');
          const nonStory = await config('csf-strict', 'Example.js');
          console.log(JSON.stringify({ csf: csf.rules, strict: strict.rules, nonStory: nonStory.rules }));
        })().catch(error => { console.error(error); process.exitCode = 1; });
      `,
    ],
    { cwd, encoding: 'utf8' }
  );
  expect(status, stderr).toBe(0);
  const { csf, strict, nonStory } = JSON.parse(stdout);
  expect(strict).toMatchObject(csf);
  expect(strict).toMatchObject({
    'storybook/default-exports': ['error'],
    'storybook/no-stories-of': ['error'],
    'storybook/no-title-property-in-meta': ['error'],
  });
  expect(nonStory).not.toHaveProperty('storybook/no-stories-of');
  expect(nonStory).not.toHaveProperty('storybook/no-title-property-in-meta');
});

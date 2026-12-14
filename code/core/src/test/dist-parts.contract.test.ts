import { existsSync, globSync, readFileSync } from 'node:fs';

import { parseSync } from 'oxc-parser';
import { join, relative } from 'pathe';
import { describe, expect, it } from 'vitest';

const CODE = join(import.meta.dirname, '../../..');
const CORE_BUILT = existsSync(join(CODE, 'core/dist/test/index.js'));

const importedSpecifiers = (file: string, source: string) => {
  const { module } = parseSync(file, source);
  return [
    ...module.staticImports.map(({ moduleRequest }) => moduleRequest.value),
    ...module.staticExports.flatMap(({ entries }) =>
      entries.map(({ moduleRequest }) => moduleRequest?.value)
    ),
    ...module.dynamicImports.map(({ moduleRequest: { start, end } }) =>
      source.slice(start + 1, end - 1)
    ),
  ];
};

describe('storybook/test in the code of Storybook itself', () => {
  it.runIf(process.env.CI)('is built before this suite runs', () => {
    expect(CORE_BUILT).toBe(true);
  });

  it.runIf(CORE_BUILT)('is imported by its parts, storybook/internal/test/*, never whole', () => {
    const builtFiles = globSync(
      ['core/dist/**/*.js', '{addons,renderers,frameworks,lib}/*/{dist,static}/**/*.js'],
      { cwd: CODE }
    ).map((file) => join(CODE, file));

    const importersOfTheWholeEntry = builtFiles.filter((file) => {
      const source = readFileSync(file, 'utf-8');
      return (
        source.includes('storybook/test') &&
        importedSpecifiers(file, source).includes('storybook/test')
      );
    });

    expect(importersOfTheWholeEntry.map((file) => relative(CODE, file))).toEqual([]);
  });
});

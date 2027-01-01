import { expect, it } from 'vitest';

import { docgenDependencies } from './docgen-dependencies.ts';

it('lists a file once when the resolver and TypeScript write its path differently', () => {
  const { files } = docgenDependencies({
    manager: {
      getTsconfigs: () => ['C:/repo/tsconfig.json'],
      getIncludedFiles: () => [],
    },
    inputs: [],
    compared: new Map([[{}, new Set(['C:/repo/src/Button.tsx'])]]),
    filesRead: new Set(['C:\\repo\\src\\Button.tsx']),
  });

  expect(files).toEqual([
    'C:/repo/tsconfig.json',
    'C:/repo/src/Button.tsx',
    'C:/repo',
    'C:/repo/src',
  ]);
});

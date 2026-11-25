import * as fs from 'node:fs/promises';
import { resolve } from 'pathe';
import { fs as memoryFs, vol } from 'memfs';
import { vi } from 'vitest';
import type { IndexEntry } from 'storybook/internal/types';

import { resolveCsfComponent } from '../component-docgen/resolve-component/resolve-component.ts';

export const entry: IndexEntry = {
  id: 'example--default',
  title: 'Example',
  name: 'Default',
  type: 'story',
  subtype: 'story',
  importPath: resolve('input.stories.ts'),
};

// Needs `node:fs/promises` and `resolve-component.ts` mocked by the test file.
export const readStoryFilesFromMemory = () => {
  vol.reset();
  vi.mocked(fs.readFile).mockImplementation(async (path) => {
    if (typeof path !== 'string') throw new Error('Expected a story file path');
    const value = await memoryFs.promises.readFile(path, 'utf8');
    return typeof value === 'string' ? value : value.toString('utf8');
  });
  vi.mocked(resolveCsfComponent).mockReturnValue(undefined);
};

import { readFile } from 'node:fs/promises';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fs as memfs, vol } from 'memfs';

import { getPreviewUsesGlobals } from './get-preview-uses-globals.ts';

vi.mock('node:fs/promises', { spy: true });

const previewPath = '/project/.storybook/preview.ts';

const usesGlobals = (source: string) => {
  vol.fromJSON({ [previewPath]: source });
  return getPreviewUsesGlobals(previewPath);
};

beforeEach(() => {
  vol.reset();
  vi.mocked(readFile).mockImplementation(memfs.promises.readFile as typeof readFile);
});

describe('getPreviewUsesGlobals', () => {
  it.each([
    ['default export globals', 'export default { globals: { theme: "dark" } };'],
    ['default export globalTypes', 'export default { globalTypes: { theme: {} } };'],
    ['a quoted property key', 'export default { "globals": { theme: "dark" } };'],
    ['named export globals', 'export const globals = { theme: "dark" };'],
    ['typed named export globalTypes', 'export const globalTypes: Preview["globalTypes"] = {};'],
    ['a definePreview call', 'export default definePreview({ globalTypes: { locale: {} } });'],
  ])('returns true for %s', async (_, source) => {
    await expect(usesGlobals(source)).resolves.toBe(true);
  });

  it.each([
    ['no globals', 'export default { parameters: { backgrounds: {} } };'],
    ['initialGlobals only', 'export default { initialGlobals: { theme: "dark" } };'],
    [
      'a decorator destructuring globals',
      'export default { decorators: [(Story, { globals }) => Story()] };',
    ],
    [
      'a decorator reading context.globals',
      'export default { decorators: [(Story, context) => Story({ theme: context.globals.theme })] };',
    ],
    ['an identifier containing globals', 'export default { myGlobals: { a: 1 } };'],
  ])('returns false for %s', async (_, source) => {
    await expect(usesGlobals(source)).resolves.toBe(false);
  });

  it('rejects when the preview file cannot be read', async () => {
    await expect(getPreviewUsesGlobals('/project/.storybook/missing.ts')).rejects.toThrow();
  });
});

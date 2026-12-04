import { afterEach, expect, test, vi } from 'vitest';

// A factory that throws is the only way to fail on import; `spy: true` mocks still load the module.
const loadBlocks = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error('the docs blocks must load only for a docs page');
  })
);
vi.mock('@storybook/addon-docs/blocks', loadBlocks);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  loadBlocks.mockClear();
});

test('loads the addon entry without the docs blocks', async () => {
  await expect(import('./index.ts')).resolves.toBeDefined();

  expect(loadBlocks).not.toHaveBeenCalled();
});

test('starts loading the docs blocks when the preview opens on a docs page', async () => {
  vi.stubGlobal('location', { search: '?id=example-button--docs&viewMode=docs' });

  await expect(import('./index.ts')).resolves.toBeDefined();

  await vi.waitFor(() => expect(loadBlocks).toHaveBeenCalled());
});

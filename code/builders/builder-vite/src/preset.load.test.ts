import { expect, it, vi } from 'vitest';

// A factory instead of `spy: true`, because only a factory runs when the module is loaded.
const vite = vi.hoisted(() => ({ loaded: false }));
vi.mock('vite', async (importOriginal) => {
  vite.loaded = true;
  return importOriginal();
});

it('does not load Vite when the preset is imported', async () => {
  await import('./preset.ts');

  expect(vite.loaded).toBe(false);
});

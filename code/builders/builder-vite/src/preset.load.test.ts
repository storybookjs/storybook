import { expect, it, vi } from 'vitest';

const vite = vi.hoisted(() => ({ loaded: false }));
vi.mock('vite', async (importOriginal) => {
  vite.loaded = true;
  return importOriginal();
});

it('does not load Vite when the preset is imported', async () => {
  await import('./preset.ts');

  expect(vite.loaded).toBe(false);
});

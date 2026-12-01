import { expect, it, vi } from 'vitest';

// Factories instead of `spy: true`, because only a factory runs when the module is loaded.
const loaded = vi.hoisted(() => new Set<string>());
vi.mock('vite', async (importOriginal) => {
  loaded.add('vite');
  return importOriginal();
});
vi.mock('./core-plugins.ts', async (importOriginal) => {
  loaded.add('./core-plugins.ts');
  return importOriginal();
});
vi.mock('./vite-config.ts', async (importOriginal) => {
  loaded.add('./vite-config.ts');
  return importOriginal();
});

it('loads neither Vite nor the plugins when the preset is imported', async () => {
  await import('./preset.ts');

  expect([...loaded]).toEqual([]);
});

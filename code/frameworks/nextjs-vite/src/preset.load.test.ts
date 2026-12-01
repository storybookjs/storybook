import { expect, it, vi } from 'vitest';

// Factories instead of `spy: true`, because only a factory runs when the module is loaded.
const loaded = vi.hoisted(() => new Set<string>());
vi.mock('vite-plugin-storybook-nextjs', async (importOriginal) => {
  loaded.add('vite-plugin-storybook-nextjs');
  return importOriginal();
});
vi.mock('vite', async (importOriginal) => {
  loaded.add('vite');
  return importOriginal();
});

it('loads neither the Next.js Vite plugin nor Vite when the preset is imported', async () => {
  await import('./preset.ts');

  expect([...loaded]).toEqual([]);
});

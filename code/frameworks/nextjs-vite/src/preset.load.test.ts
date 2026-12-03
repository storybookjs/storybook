import { registerHooks } from 'node:module';

import { expect, it } from 'vitest';

it('loads neither Next.js nor Vite when the preset is imported', async () => {
  const loaded = new Set<string>();
  // A module hook, because `vi.mock` matches single module ids, and Next.js loads hundreds of
  // `next/dist/...` files itself.
  const hooks = registerHooks({
    load(url, context, nextLoad) {
      const match = url.match(/\/node_modules\/(next|vite)\//);
      if (match) {
        loaded.add(match[1]);
      }
      return nextLoad(url, context);
    },
  });

  try {
    await import('./preset.ts');
  } finally {
    hooks.deregister();
  }

  expect([...loaded]).toEqual([]);
});

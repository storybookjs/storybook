import { expect, it } from 'vitest';

import Button from './button.svelte';
import Example from './example.svelte';
import * as Stories from './module-scope.stories.svelte';

it('hands out the imports of both scripts, what the module script declares, and the rest of the instance script', () => {
  // Under the path of the file from where the tests run, beside its exports and not among them.
  const [, moduleScope] =
    Object.entries(
      (globalThis as { __STORYBOOK_MODULE_SCOPES__?: Record<string, () => unknown> })
        .__STORYBOOK_MODULE_SCOPES__ ?? {}
    ).find(([importPath]) => importPath.endsWith('/svelte-csf/module-scope.stories.svelte')) ?? [];

  expect(Object.keys(Stories)).not.toContain('__moduleScope');
  expect(moduleScope?.()).toEqual({
    defineMeta: expect.any(Function),
    Example,
    Story: expect.any(Function),
    Button,
    __instanceScript: 'let count = $state(0);',
  });
});

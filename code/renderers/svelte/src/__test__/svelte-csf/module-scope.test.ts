import { expect, it } from 'vitest';

import Button from './button.svelte';
import Example from './example.svelte';
import * as Stories from './module-scope.stories.svelte';

it('hands out the imports of both scripts, what the module script declares, and the rest of the instance script', () => {
  // The `.svelte` module types know no exports but the component.
  const { __moduleScope } = Stories as unknown as { __moduleScope: () => Record<string, unknown> };

  expect(__moduleScope()).toEqual({
    defineMeta: expect.any(Function),
    Example,
    Story: expect.any(Function),
    Button,
    __instanceScript: 'let count = $state(0);',
  });
});

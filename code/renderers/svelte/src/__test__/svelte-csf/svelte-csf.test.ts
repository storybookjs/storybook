import { cleanup } from '@testing-library/svelte';
import { afterEach, expect, it } from 'vitest';

import { composeStories } from '../../portable-stories.ts';
import * as AsChildStories from './as-child.stories.svelte';
import * as ExampleStories from './example.stories.svelte';

afterEach(() => {
  cleanup();
});

it('renders a story whose asChild prop changes', async () => {
  // The `.svelte` module types have no default export, which composeStories needs.
  const { Dynamic } = composeStories(AsChildStories as never) as Record<string, any>;

  await Dynamic.run();
});

it('says a story that draws its children as they are reads no args, so its controls are of its markup', () => {
  const stories = composeStories(ExampleStories as never) as Record<string, any>;

  expect(
    Object.fromEntries(
      ['Default', 'ChildrenForwared', 'AsChild'].map((name) => [
        name,
        stories[name].parameters.__isArgsStory,
      ])
    )
  ).toEqual({ Default: true, ChildrenForwared: true, AsChild: false });
});

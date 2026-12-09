import { cleanup } from '@testing-library/svelte';
import { afterEach, expect, it } from 'vitest';

import { composeStories } from '../../portable-stories.ts';
import * as AsChildStories from './as-child.stories.svelte';
import * as ExampleStories from './example.stories.svelte';
import * as NoComponentStories from './no-component.stories.svelte';

afterEach(() => {
  cleanup();
});

it('renders a story whose asChild prop changes', async () => {
  // The `.svelte` module types have no default export, which composeStories needs.
  const { Dynamic } = composeStories(AsChildStories as never) as Record<string, any>;

  await Dynamic.run();
});

it('says a story that draws its children as they are reads no args, so its controls are of its markup', () => {
  const readArgs = (stories: Record<string, any>) =>
    Object.fromEntries(
      Object.entries(stories).map(([name, story]) => [name, story.parameters.__isArgsStory])
    );

  expect(readArgs(composeStories(ExampleStories as never))).toMatchObject({
    Default: true,
    ChildrenForwared: true,
    AsChild: false,
  });
  // Without a component to give them to, children are drawn as they are too.
  expect(readArgs(composeStories(NoComponentStories as never))).toEqual({
    PlainChildren: false,
    Empty: true,
  });
});

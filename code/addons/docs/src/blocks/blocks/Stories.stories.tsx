import type { Meta, StoryObj } from '@storybook/react-vite';

import { requireChannel } from 'storybook/internal/channels';
import { RESET_STORY_ARGS, STORY_ARGS_UPDATED } from 'storybook/internal/core-events';
import { expect, userEvent, within } from 'storybook/test';

import * as ForceInitialArgsStories from '../examples/ForceInitialArgs.stories.tsx';
import * as ForceInitialArgsMetaParameterStories from '../examples/ForceInitialArgsMetaParameter.stories.tsx';
import * as ForceInitialArgsStoryParameterStories from '../examples/ForceInitialArgsStoryParameter.stories.tsx';
import type { DocsContextProps } from './DocsContext.ts';
import { Stories } from './Stories';

const meta = {
  component: Stories,
  parameters: {
    layout: 'fullscreen',
    docsStyles: true,
    chromatic: {
      delay: 2000,
    },
  },
} satisfies Meta<typeof Stories>;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Reset a referenced fixture story's args back to its initial args, so a play that changed them
 * cannot leak into another story running in the same preview session. The listener is registered
 * before emitting, so the acknowledgement cannot be missed.
 */
const resetFixtureArgs = async (
  channel: ReturnType<typeof requireChannel>,
  storyId: string
): Promise<void> => {
  const resetPromise = new Promise<void>((resolve) => {
    channel.once(STORY_ARGS_UPDATED, resolve);
  });
  channel.emit(RESET_STORY_ARGS, { storyId });
  await resetPromise;
};

export const Default: Story = {
  parameters: {
    relativeCsfPaths: ['../examples/Button.stories'],
  },
};
export const WithoutPrimary: Story = {
  args: { includePrimary: false },
  parameters: {
    relativeCsfPaths: ['../examples/Button.stories'],
  },
};
export const DifferentToolbars: Story = {
  parameters: {
    relativeCsfPaths: ['../examples/StoriesParameters.stories'],
  },
};
export const NoAutodocs: Story = {
  parameters: {
    relativeCsfPaths: ['../examples/ButtonNoAutodocs.stories'],
  },
};
export const SomeAutodocs: Story = {
  parameters: {
    relativeCsfPaths: ['../examples/ButtonSomeAutodocs.stories'],
  },
};

export const ForceInitialArgs: Story = {
  parameters: {
    relativeCsfPaths: ['../examples/ForceInitialArgs.stories'],
    chromatic: { disableSnapshot: true },
  },
  // The `useArgs` story keeps its initial args by default: clicking the button updates the args
  // in the store, but the rendered story still shows the initial label.
  play: async ({ canvasElement, loaded }) => {
    const docsContext = loaded.docsContext as DocsContextProps;
    const { story } = docsContext.resolveOf(ForceInitialArgsStories.Primary, ['story']);
    const channel = requireChannel();
    try {
      const canvas = within(canvasElement);
      await canvas.findByText('Button');

      const updatedPromise = new Promise<void>((resolve) => {
        channel.once(STORY_ARGS_UPDATED, resolve);
      });
      await userEvent.click(canvas.getByText('Button'));
      await updatedPromise;

      await expect(canvas.getByText('Button')).toBeInTheDocument();
      await expect(canvas.queryByText('Updated')).not.toBeInTheDocument();
    } finally {
      await resetFixtureArgs(channel, story.id);
    }
  },
};

export const ForceInitialArgsDisabled: Story = {
  args: { forceInitialArgs: false },
  parameters: {
    relativeCsfPaths: ['../examples/ForceInitialArgs.stories'],
    chromatic: { disableSnapshot: true },
  },
  // With `forceInitialArgs={false}` the `useArgs` story is interactive: clicking the button
  // updates the args and the rendered story shows the updated label.
  play: async ({ canvasElement, loaded }) => {
    const docsContext = loaded.docsContext as DocsContextProps;
    const { story } = docsContext.resolveOf(ForceInitialArgsStories.Primary, ['story']);
    const channel = requireChannel();
    try {
      const canvas = within(canvasElement);
      await canvas.findByText('Button');

      await userEvent.click(canvas.getByText('Button'));
      await expect(await canvas.findByText('Updated')).toBeInTheDocument();
    } finally {
      await resetFixtureArgs(channel, story.id);
    }
  },
};

export const ForceInitialArgsFromMetaParameter: Story = {
  parameters: {
    relativeCsfPaths: ['../examples/ForceInitialArgsMetaParameter.stories'],
    chromatic: { disableSnapshot: true },
  },
  // The fixture's meta sets `parameters.docs.stories.forceInitialArgs: false`, so the story is
  // interactive in the Stories block with no `forceInitialArgs` prop on the block.
  play: async ({ canvasElement, loaded }) => {
    const docsContext = loaded.docsContext as DocsContextProps;
    const { story } = docsContext.resolveOf(ForceInitialArgsMetaParameterStories.Primary, [
      'story',
    ]);
    const channel = requireChannel();
    try {
      const canvas = within(canvasElement);
      await canvas.findByText('Button');

      await userEvent.click(canvas.getByText('Button'));
      await expect(await canvas.findByText('Updated')).toBeInTheDocument();
    } finally {
      await resetFixtureArgs(channel, story.id);
    }
  },
};

export const ForceInitialArgsFromStoryParameter: Story = {
  parameters: {
    relativeCsfPaths: ['../examples/ForceInitialArgsStoryParameter.stories'],
    chromatic: { disableSnapshot: true },
  },
  // The fixture story itself sets `parameters.docs.stories.forceInitialArgs: false`, so it is
  // interactive in the Stories block with no `forceInitialArgs` prop on the block and no
  // component-level parameter.
  play: async ({ canvasElement, loaded }) => {
    const docsContext = loaded.docsContext as DocsContextProps;
    const { story } = docsContext.resolveOf(ForceInitialArgsStoryParameterStories.Primary, [
      'story',
    ]);
    const channel = requireChannel();
    try {
      const canvas = within(canvasElement);
      await canvas.findByText('Button');

      await userEvent.click(canvas.getByText('Button'));
      await expect(await canvas.findByText('Updated')).toBeInTheDocument();
    } finally {
      await resetFixtureArgs(channel, story.id);
    }
  },
};

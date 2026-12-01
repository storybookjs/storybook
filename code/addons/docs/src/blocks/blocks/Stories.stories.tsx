import type { Meta, StoryObj } from '@storybook/react-vite';

import { STORY_ARGS_UPDATED } from 'storybook/internal/core-events';
import type { Channel } from 'storybook/internal/channels';
import { expect, userEvent, within } from 'storybook/test';

import { Stories } from './Stories';

const channel = (window as any).__STORYBOOK_ADDONS_CHANNEL__ as Channel;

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
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('Button');

    const updatedPromise = new Promise<void>((resolve) => {
      channel.once(STORY_ARGS_UPDATED, resolve);
    });
    await userEvent.click(canvas.getByText('Button'));
    await updatedPromise;

    await expect(canvas.getByText('Button')).toBeInTheDocument();
    await expect(canvas.queryByText('Updated')).not.toBeInTheDocument();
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
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('Button');

    await userEvent.click(canvas.getByText('Button'));
    await expect(await canvas.findByText('Updated')).toBeInTheDocument();
  },
};

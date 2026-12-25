import type { Meta, StoryObj } from '@storybook/react-vite';

import { expect } from 'storybook/test';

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
export const WithoutPrimaryWhenPrimaryUsesMount: Story = {
  args: { includePrimary: false },
  parameters: {
    relativeCsfPaths: ['../examples/DocsPageMountPrimary.stories'],
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText('This is the description for the other story')
    ).toBeVisible();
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

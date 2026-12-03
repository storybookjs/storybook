import React from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { useArgs } from 'storybook/preview-api';

import { Button } from './Button.tsx';

/**
 * A controlled component story: the button label lives in args and the button updates its own
 * args when clicked. Unlike the plain ForceInitialArgs fixture, the story itself sets
 * `docs.stories.forceInitialArgs: false`, so it is interactive in the Stories block without a
 * `forceInitialArgs` prop on the block and without a component-level parameter.
 */
const meta = {
  title: 'examples/Force initial args story parameter',
  component: Button,
  tags: ['autodocs'],
} satisfies Meta<typeof Button>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Primary: Story = {
  args: {
    primary: true,
    label: 'Button',
  },
  parameters: {
    docs: {
      stories: {
        forceInitialArgs: false,
      },
    },
  },
  render: (args) => {
    const [{ label }, updateArgs] = useArgs();
    return <Button {...args} label={label} onClick={() => updateArgs({ label: 'Updated' })} />;
  },
};

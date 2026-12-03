import React from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { useArgs } from 'storybook/preview-api';

import { Button } from './Button.tsx';

/**
 * A controlled component story: the button label lives in args and the button updates its own
 * args when clicked. Unlike the plain ForceInitialArgs fixture, the component's meta sets
 * `docs.stories.forceInitialArgs: false`, so its stories are interactive in the Stories block
 * without a `forceInitialArgs` prop on the block.
 */
const meta = {
  title: 'examples/Force initial args meta parameter',
  component: Button,
  tags: ['autodocs'],
  parameters: {
    docs: {
      stories: {
        forceInitialArgs: false,
      },
    },
  },
} satisfies Meta<typeof Button>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Primary: Story = {
  args: {
    primary: true,
    label: 'Button',
  },
  render: (args) => {
    const [{ label }, updateArgs] = useArgs();
    return <Button {...args} label={label} onClick={() => updateArgs({ label: 'Updated' })} />;
  },
};

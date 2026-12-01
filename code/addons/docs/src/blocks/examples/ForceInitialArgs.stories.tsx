import React from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { useArgs } from 'storybook/preview-api';

import { Button } from './Button.tsx';

/**
 * A controlled component story: the button label lives in args and the button updates its own
 * args when clicked. Used by the Stories block stories to verify `forceInitialArgs`: with the
 * default (`true`) the button keeps showing its initial label after the click, with
 * `forceInitialArgs={false}` it shows the updated label.
 */
const meta = {
  title: 'examples/Force initial args',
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
  render: (args) => {
    const [{ label }, updateArgs] = useArgs();
    return <Button {...args} label={label} onClick={() => updateArgs({ label: 'Updated' })} />;
  },
};

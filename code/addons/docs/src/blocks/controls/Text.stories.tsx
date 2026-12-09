import React, { useEffect, useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { expect, fn, userEvent } from 'storybook/test';

import { TextControl } from './Text';

const meta = {
  component: TextControl,
  tags: ['autodocs'],
  parameters: { withRawArg: 'value', controls: { include: ['value', 'maxLength'] } },
  args: {
    name: 'text',
    onChange: fn(),
  },
} satisfies Meta<typeof TextControl>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Basic: Story = {
  args: {
    value: 'Storybook says hi. 👋',
  },
};

export const Empty: Story = {
  args: {
    value: '',
  },
};

export const Undefined: Story = {
  args: {
    value: undefined,
  },
};

export const WithMaxLength: Story = {
  args: {
    value: "You can't finish this sente",
    maxLength: 28,
  },
};

export const BasicReadonly: Story = {
  args: {
    value: 'Storybook says hi. 👋',
    argType: {
      table: {
        readonly: true,
      },
    },
  },
};

export const UndefinedReadonly: Story = {
  args: {
    value: undefined,
    argType: {
      table: {
        readonly: true,
      },
    },
  },
};

/**
 * "Set string" sets the value with the `onChange` the control has when it is pressed, which the
 * controls of an element of a story's code change after each write.
 */
export const SetsWithTheOnChangeItHasNow: Story = {
  args: { value: undefined },
  render: function Render(args) {
    const [now, setNow] = useState(false);
    useEffect(() => setNow(true), []);
    return <TextControl {...args} onChange={now ? args.onChange : () => {}} />;
  },
  play: async ({ args, canvas }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Set string' }));
    await expect(args.onChange).toHaveBeenCalledWith('');
  },
};

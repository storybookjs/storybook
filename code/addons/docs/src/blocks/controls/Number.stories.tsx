import React, { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { expect, fireEvent, fn, waitFor } from 'storybook/test';

import { NumberControl } from './Number';

const meta = {
  component: NumberControl,
  tags: ['autodocs'],
  parameters: { withRawArg: 'value', controls: { include: ['value', 'min', 'max', 'step'] } },
  args: {
    name: 'number',
    onChange: fn(),
  },
} satisfies Meta<typeof NumberControl>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Undefined: Story = {
  args: { value: undefined },
};
// for security reasons a file input field cannot have an initial value, so it doesn't make sense to have stories for it

export const Ten: Story = {
  args: { value: 10 },
};
export const Zero: Story = {
  args: { value: 0 },
};

export const WithMin: Story = {
  args: { min: 1, value: 3 },
};
export const WithMax: Story = {
  args: { max: 7, value: 3 },
};
export const WithMinAndMax: Story = {
  args: { min: -2, max: 5, value: 3 },
};

export const TypingWithMinAndMax: Story = {
  args: { min: 100, max: 600, value: 200 },
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return (
      <NumberControl
        {...args}
        value={value}
        onChange={(newValue) => {
          args.onChange(newValue);
          setValue(newValue);
        }}
      />
    );
  },
  play: async ({ canvas, args, step, userEvent }) => {
    const input = await canvas.findByRole('spinbutton');

    await step('A number within the limits can be typed', async () => {
      await userEvent.clear(input);
      await userEvent.type(input, '3');
      await expect(input).toHaveValue(3);
      await expect(args.onChange).toHaveBeenLastCalledWith(100);

      await userEvent.type(input, '50');
      await expect(input).toHaveValue(350);
      await expect(args.onChange).toHaveBeenLastCalledWith(350);
    });

    await step('A number below the minimum becomes the minimum on blur', async () => {
      await userEvent.clear(input);
      await userEvent.type(input, '50');
      await userEvent.tab();
      await waitFor(() => expect(input).toHaveValue(100));
      await expect(args.onChange).toHaveBeenLastCalledWith(100);
    });

    await step('A number above the maximum becomes the maximum on Enter', async () => {
      await userEvent.clear(input);
      await userEvent.type(input, '700{Enter}');
      await waitFor(() => expect(input).toHaveValue(600));
      await expect(args.onChange).toHaveBeenLastCalledWith(600);
    });
  },
};

export const ChangedFromOutside: Story = {
  args: { min: 100, max: 600, value: 50 },
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return (
      <>
        <NumberControl {...args} value={value} onChange={setValue} />
        <button onClick={() => setValue(50)}>Set to 50</button>
        <button onClick={() => setValue(100)}>Set to 100</button>
      </>
    );
  },
  play: async ({ canvas, step, userEvent }) => {
    const input = await canvas.findByRole('spinbutton');
    const setTo = async (value: number) => {
      await userEvent.click(canvas.getByRole('button', { name: `Set to ${value}` }));
      await waitFor(() => expect(input).toHaveValue(value));
    };

    await step('An outside value replaces the text', async () => {
      await expect(input).toHaveValue(50);
      await setTo(100);
    });

    await step('It also does after a change without focus', async () => {
      // Firefox does not focus the field when its arrows are clicked, so there is no blur
      await fireEvent.change(input, { target: { value: '101' } });
      await setTo(50);
      await setTo(100);
    });
  },
};

export const LessThanMin: Story = {
  args: { min: 3, value: 1 },
};
export const MoreThanMax: Story = {
  args: { max: 3, value: 6 },
};

export const WithStep: Story = {
  args: { step: 5, value: 3 },
};

export const Readonly: Story = {
  args: {
    value: 3,
    argType: { table: { readonly: true } },
  },
};

export const ReadonlyAndUndefined: Story = {
  args: {
    value: undefined,
    argType: { table: { readonly: true } },
  },
};

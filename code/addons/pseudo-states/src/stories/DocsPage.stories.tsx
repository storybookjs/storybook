import type { Meta, StoryObj } from '@storybook/react-vite';

import { Button } from './Button.tsx';

const meta = {
  title: 'DocsPage',
  component: Button,
  tags: ['autodocs'],
  render: (args, context) => <Button {...args}>{context.name}</Button>,
} satisfies Meta<typeof Button>;

export default meta;

type Story = StoryObj<typeof meta>;

// The first story is also the primary story, so the docs page renders it twice.
export const HoverSelector: Story = {
  parameters: {
    pseudo: { hover: ['button'] },
  },
};

export const Hover: Story = {
  parameters: {
    pseudo: { hover: true },
  },
};

import React from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { expect } from 'storybook/test';

import { AddonErrorBoundary } from './AddonErrorBoundary.tsx';

const Broken = () => {
  throw new Error('This addon is broken on purpose');
};

const meta = {
  component: AddonErrorBoundary,
  args: { name: 'overlay', fallback: <p>Something else</p>, children: <p>The addon</p> },
} satisfies Meta<typeof AddonErrorBoundary>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Working: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('The addon')).toBeVisible();
  },
};

export const ShowsFallback: Story = {
  args: { children: <Broken /> },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Something else')).toBeVisible();
  },
};

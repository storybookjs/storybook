import React from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';
import { destroyAnnouncer } from '@react-aria/live-announcer';

import { expect, waitFor } from 'storybook/test';

import { Preview } from './Preview.tsx';

const meta = {
  component: Preview,
  beforeEach: async () => {
    destroyAnnouncer();
  },
  args: {
    inline: true,
    withToolbar: true,
  },
  render: (args) => (
    <Preview {...args}>
      <div style={{ height: 36, display: 'flex', alignItems: 'center' }}>Story</div>
    </Preview>
  ),
} satisfies Meta<typeof Preview>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ZoomAnnouncements: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Zoom in' }));
    await waitFor(() =>
      expect(document.body).toHaveLiveRegion({ text: 'Zoom: 125%', level: 'polite' })
    );

    await userEvent.click(canvas.getByRole('button', { name: 'Zoom out' }));
    await waitFor(() =>
      expect(document.body).toHaveLiveRegion({ text: 'Zoom: 100%', level: 'polite' })
    );

    await userEvent.click(canvas.getByRole('button', { name: 'Zoom in' }));
    await waitFor(() =>
      expect(document.body).toHaveLiveRegion({ text: 'Zoom: 125%', level: 'polite' })
    );

    await userEvent.click(canvas.getByRole('button', { name: 'Reset zoom' }));
    await waitFor(() =>
      expect(document.body).toHaveLiveRegion({ text: 'Zoom: 100%', level: 'polite' })
    );
  },
};

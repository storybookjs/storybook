import React, { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-vite';
import { destroyAnnouncer } from '@react-aria/live-announcer';

import { expect, fn, waitFor } from 'storybook/test';

import { Toolbar } from './Toolbar';

const meta = {
  component: Toolbar,
  beforeEach: async () => {
    destroyAnnouncer();
  },
  args: {
    zoom: fn(),
    resetZoom: fn(),
    scale: 1,
  },
  render: (args) => {
    const [scale, setScale] = useState(args.scale);
    return (
      <div style={{ position: 'relative', height: 40 }}>
        <Toolbar
          {...args}
          scale={scale}
          zoom={(factor) => {
            args.zoom(factor);
            setScale((current) => current * factor);
          }}
          resetZoom={() => {
            args.resetZoom();
            setScale(1);
          }}
        />
      </div>
    );
  },
} satisfies Meta<typeof Toolbar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const ZoomAnnouncements: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Zoom in' }));
    await expect(args.zoom).toHaveBeenCalledWith(0.8);
    await waitFor(() =>
      expect(document.body).toHaveLiveRegion({ text: 'Zoom: 125%', level: 'polite' })
    );

    await userEvent.click(canvas.getByRole('button', { name: 'Zoom out' }));
    await expect(args.zoom).toHaveBeenCalledWith(1.25);
    await waitFor(() =>
      expect(document.body).toHaveLiveRegion({ text: 'Zoom: 100%', level: 'polite' })
    );

    await userEvent.click(canvas.getByRole('button', { name: 'Zoom in' }));
    await waitFor(() =>
      expect(document.body).toHaveLiveRegion({ text: 'Zoom: 125%', level: 'polite' })
    );

    await userEvent.click(canvas.getByRole('button', { name: 'Reset zoom' }));
    await expect(args.resetZoom).toHaveBeenCalled();
    await waitFor(() =>
      expect(document.body).toHaveLiveRegion({ text: 'Zoom: 100%', level: 'polite' })
    );
  },
};

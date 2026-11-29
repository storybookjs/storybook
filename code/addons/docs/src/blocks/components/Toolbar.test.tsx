// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import React, { useState } from 'react';

import { ThemeProvider, convert, themes } from 'storybook/theming/emotion';

import { Toolbar } from './Toolbar';

const announce = vi.hoisted(() => vi.fn());

vi.mock('@react-aria/live-announcer', () => ({
  announce,
}));

function ZoomToolbar({
  zoom = vi.fn(),
  resetZoom = vi.fn(),
  initialScale = 1,
}: {
  zoom?: (factor: number) => void;
  resetZoom?: () => void;
  initialScale?: number;
}) {
  const [scale, setScale] = useState(initialScale);
  return (
    <ThemeProvider theme={convert(themes.light)}>
      <div style={{ position: 'relative', height: 40 }}>
        <Toolbar
          scale={scale}
          zoom={(factor) => {
            zoom(factor);
            setScale((current) => current * factor);
          }}
          resetZoom={() => {
            resetZoom();
            setScale(1);
          }}
        />
      </div>
    </ThemeProvider>
  );
}

describe('Toolbar zoom announcements', () => {
  afterEach(() => {
    cleanup();
    announce.mockClear();
  });

  it('announces the visual zoom percentage after zoom in, zoom out, and reset', async () => {
    const user = userEvent.setup();
    const zoom = vi.fn();
    const resetZoom = vi.fn();
    render(<ZoomToolbar zoom={zoom} resetZoom={resetZoom} />);

    await user.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(zoom).toHaveBeenCalledWith(0.8);
    expect(announce).toHaveBeenLastCalledWith('Zoom: 125%', 'polite');

    await user.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(zoom).toHaveBeenCalledWith(1.25);
    expect(announce).toHaveBeenLastCalledWith('Zoom: 100%', 'polite');

    await user.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(announce).toHaveBeenLastCalledWith('Zoom: 125%', 'polite');

    await user.click(screen.getByRole('button', { name: 'Reset zoom' }));
    expect(resetZoom).toHaveBeenCalled();
    expect(announce).toHaveBeenLastCalledWith('Zoom: 100%', 'polite');
  });
});

import type { StoryContext } from '@storybook/react-vite';
import { destroyAnnouncer } from '@react-aria/live-announcer';

import { expect, fireEvent, fn, screen, waitFor, within } from 'storybook/test';

import preview from '../../../../../../.storybook/preview.tsx';
import { Zoom, ZoomConsumer, ZoomProvider } from './zoom.tsx';

const openDialog = async (context: StoryContext<typeof Zoom>) => {
  const zoom = await context.canvas.findByRole('switch', { name: 'Change zoom level' });
  await context.userEvent.click(zoom);
  return screen.findByRole('dialog');
};

const meta = preview.meta({
  component: Zoom,
  args: {
    value: 1,
    zoomIn: fn(),
    zoomOut: fn(),
    zoomTo: fn(),
    zoomBy: fn(),
  },
  beforeEach: async () => {
    destroyAnnouncer();
  },
  render: (args: Parameters<typeof Zoom>[0]) => {
    return (
      <ZoomProvider shouldScale initialZoom={args.value}>
        <ZoomConsumer>
          {({ value, set }) => (
            <Zoom
              value={value}
              zoomIn={() => set(value + 0.5)}
              zoomOut={() => set(value - 0.5)}
              zoomTo={set}
              zoomBy={(delta: number) => set(Math.max(0.01, value + delta))}
            />
          )}
        </ZoomConsumer>
      </ZoomProvider>
    );
  },
  play: async (context) => {
    await openDialog(context as any);
  },
});

export default meta;

export const Default = meta.story({});

export const ZoomIn = meta.story({
  play: async (context) => {
    const dialog = await openDialog(context as any);
    const zoomIn = await within(dialog).findByRole('button', { name: 'Zoom in' });
    await context.userEvent.click(zoomIn);
    await waitFor(() =>
      expect(document.body).toHaveLiveRegion({ text: 'Zoom: 150%', level: 'polite' })
    );
  },
});

export const ZoomOut = meta.story({
  play: async (context) => {
    const dialog = await openDialog(context as any);
    const zoomOut = await within(dialog).findByRole('button', { name: 'Zoom out' });
    await context.userEvent.click(zoomOut);
    await waitFor(() =>
      expect(document.body).toHaveLiveRegion({ text: 'Zoom: 50%', level: 'polite' })
    );
  },
});

export const Undo = meta.story({
  play: async (context) => {
    const dialog = await openDialog(context as any);
    const zoomIn = await within(dialog).findByRole('button', { name: 'Zoom in' });
    await context.userEvent.click(zoomIn);
    await waitFor(() =>
      expect(document.body).toHaveLiveRegion({ text: 'Zoom: 150%', level: 'polite' })
    );
    const undo = await within(dialog).findByRole('button', { name: 'Reset zoom' });
    await context.userEvent.click(undo);
    await waitFor(() =>
      expect(document.body).toHaveLiveRegion({ text: 'Zoom: 100%', level: 'polite' })
    );
  },
});

export const MaxZoom = meta.story({
  args: {
    value: 8,
  },
});

export const MinZoom = meta.story({
  args: {
    value: 0.25,
  },
});

export const ArrowUpKey = meta.story({
  args: {},
  play: async ({ canvas, userEvent }) => {
    const zoom = await canvas.findByRole('switch', { name: 'Change zoom level' });
    zoom.focus();
    await userEvent.keyboard('[ArrowUp]');
    expect(zoom).toHaveTextContent('101%');
  },
});

export const ArrowDownKey = meta.story({
  args: {},
  play: async ({ canvas, userEvent }) => {
    const zoom = await canvas.findByRole('switch', { name: 'Change zoom level' });
    await zoom.focus();
    await userEvent.keyboard('[ArrowDown]');
    expect(zoom).toHaveTextContent('99%');
  },
});

export const PageUpKey = meta.story({
  args: {},
  play: async ({ canvas, userEvent }) => {
    const zoom = await canvas.findByRole('switch', { name: 'Change zoom level' });
    zoom.focus();
    await userEvent.keyboard('[PageUp]');
    expect(zoom).toHaveTextContent('150%');
  },
});

export const PageDownKey = meta.story({
  args: {},
  play: async ({ canvas, userEvent }) => {
    const zoom = await canvas.findByRole('switch', { name: 'Change zoom level' });
    zoom.focus();
    await userEvent.keyboard('[PageDown]');
    expect(zoom).toHaveTextContent('50%');
  },
});

export const HomeKey = meta.story({
  args: {},
  play: async ({ canvas, userEvent }) => {
    const zoom = await canvas.findByRole('switch', { name: 'Change zoom level' });
    zoom.focus();
    await userEvent.keyboard('[Home]');
    expect(zoom).toHaveTextContent('800%');
  },
});

export const EndKey = meta.story({
  args: {},
  play: async ({ canvas, userEvent }) => {
    const zoom = await canvas.findByRole('switch', { name: 'Change zoom level' });
    zoom.focus();
    await userEvent.keyboard('[End]');
    expect(zoom).toHaveTextContent('25%');
  },
});

export const WheelUp = meta.story({
  args: {},
  play: async ({ canvas }) => {
    const zoom = await canvas.findByRole('switch', { name: 'Change zoom level' });
    await fireEvent.wheel(zoom, { deltaY: -100 });
    await waitFor(() => expect(zoom).toHaveTextContent('150%'));
  },
});

export const WheelDown = meta.story({
  args: {},
  play: async ({ canvas }) => {
    const zoom = await canvas.findByRole('switch', { name: 'Change zoom level' });
    await fireEvent.wheel(zoom, { deltaY: 100 });
    await waitFor(() => expect(zoom).toHaveTextContent('50%'));
  },
});

import type { CSSProperties } from 'react';
import React, { useState } from 'react';

import { expect, userEvent, waitFor, within } from 'storybook/test';

import {
  getPreviewFrame,
  getPreviewFrameByWindow,
  listPreviewFrames,
} from '../../../channels/postmessage/frames.ts';
import { IFrame } from './Iframe.tsx';

export default {
  component: IFrame,
  title: 'Iframe',
  parameters: {
    layout: 'fullscreen',
    viewport: {
      viewports: {
        sized: {
          name: 'Sized',
          styles: {
            width: '700px',
            height: '700px',
          },
        },
      },
    },
    chromatic: { viewports: [700] },
  },
  globals: { sb_theme: 'light', viewport: { value: 'sized' } },
};

const style: CSSProperties = {
  maxWidth: '700px',
  height: '700px',
};

export const WorkingStory = {
  render: () => (
    <IFrame
      active
      id="iframe"
      title="Missing"
      src="/iframe.html?id=components-loader--infinite-state"
      allowFullScreen
      style={style}
      scale={1.0}
    />
  ),
  parameters: {
    chromatic: { disableSnapshot: true },
  },
};

export const WorkingDocs = {
  render: () => (
    <IFrame
      active
      id="iframe"
      title="Missing"
      src="/iframe.html?id=brand-colorpalette--docs"
      allowFullScreen
      style={style}
      scale={1.0}
    />
  ),
  parameters: {
    chromatic: { disableSnapshot: true },
  },
};

export const MissingStory = {
  render: () => (
    <IFrame
      active
      id="iframe"
      title="Missing"
      src="/iframe.html?id=missing"
      allowFullScreen
      style={style}
      scale={1.0}
    />
  ),
  parameters: {
    // Raise the threshold to ignore monospace font inconsistencies
    chromatic: { diffThreshold: 0.65 },
  },
};

export const PreparingStory = {
  render: () => (
    <IFrame
      active
      id="iframe"
      title="Preparing Story"
      src="/iframe.html?__SPECIAL_TEST_PARAMETER__=preparing-story"
      allowFullScreen
      style={style}
      scale={1.0}
    />
  ),
  parameters: {
    chromatic: { disableSnapshot: true },
  },
};

export const PreparingDocs = {
  render: () => (
    <IFrame
      active
      id="iframe"
      title="Preparing Docs"
      src="/iframe.html?__SPECIAL_TEST_PARAMETER__=preparing-docs"
      allowFullScreen
      style={style}
      scale={1.0}
    />
  ),
  parameters: {
    chromatic: { disableSnapshot: true },
  },
};

const CANVAS_ID = 'storybook-preview-iframe';
const FIRST_SRC = '/iframe.html?id=components-loader--infinite-state';
const SECOND_SRC = '/iframe.html?id=components-loader--size-adjusted';

const CanvasHarness = () => {
  const [active, setActive] = useState(true);
  const [src, setSrc] = useState(FIRST_SRC);

  return (
    <>
      <button type="button" onClick={() => setActive((current) => !current)}>
        Toggle active
      </button>
      <button type="button" onClick={() => setSrc(SECOND_SRC)}>
        Change src
      </button>
      <IFrame
        active={active}
        id={CANVAS_ID}
        title={CANVAS_ID}
        src={src}
        allowFullScreen
        style={style}
        scale={1.0}
      />
    </>
  );
};

export const RegistersCanvasFrame = {
  render: () => <CanvasHarness />,
  parameters: {
    chromatic: { disableSnapshot: true },
  },
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    const frame = canvasElement.querySelector<HTMLIFrameElement>(`#${CANVAS_ID}`)!;
    await expect(frame).not.toBeNull();

    const record = getPreviewFrame(CANVAS_ID);
    await expect(record?.element).toBe(frame);
    await expect(record).toMatchObject({ id: CANVAS_ID, kind: 'main', mode: 'live' });
    await expect(getPreviewFrameByWindow(frame.contentWindow)).toBe(record);

    await expect(frame.tagName).toBe('IFRAME');
    await expect(frame).toHaveAttribute('data-is-storybook', 'true');
    await expect(frame).toHaveAttribute('title', CANVAS_ID);
    await expect(frame).toHaveAttribute('allow', 'clipboard-write;');
    await expect(frame).toHaveAttribute('allowfullscreen');
    await expect(frame).toHaveAttribute('src', FIRST_SRC);

    await userEvent.click(canvas.getByRole('button', { name: 'Toggle active' }));
    await waitFor(() => expect(frame).toHaveAttribute('data-is-storybook', 'false'));
    await expect(getPreviewFrame(CANVAS_ID)).toBe(record);

    await userEvent.click(canvas.getByRole('button', { name: 'Toggle active' }));
    await waitFor(() => expect(frame).toHaveAttribute('data-is-storybook', 'true'));

    await userEvent.click(canvas.getByRole('button', { name: 'Change src' }));
    await waitFor(() => expect(frame).toHaveAttribute('src', SECOND_SRC));
    await expect(canvasElement.querySelector(`#${CANVAS_ID}`)).toBe(frame);
    await expect(getPreviewFrame(CANVAS_ID)).toBe(record);
    await expect(getPreviewFrameByWindow(frame.contentWindow)).toBe(record);
  },
};

export const LeavesOtherIdsUnregistered = {
  ...WorkingStory,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const frame = canvasElement.querySelector<HTMLIFrameElement>('#iframe')!;
    await expect(frame).not.toBeNull();

    await expect(getPreviewFrame('iframe')).toBeUndefined();
    await expect(listPreviewFrames().some(({ element }) => element === frame)).toBe(false);
    await expect(getPreviewFrameByWindow(frame.contentWindow)).toBeUndefined();
  },
};

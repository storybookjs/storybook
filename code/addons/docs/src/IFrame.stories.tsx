import React, { useEffect, useRef, useState } from 'react';

import { observeIframeResize } from 'storybook/internal/iframe-resize';
import type { PreparedStory } from 'storybook/internal/types';

import type { Meta, StoryObj } from '@storybook/react-vite';

import { IFrame } from './blocks/components/IFrame.tsx';
import { Story as DocsStory } from './blocks/components/Story.tsx';
import { ZoomContext } from './blocks/components/ZoomContext.ts';

const IFrameResizeLifecycle = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [storyId, setStoryId] = useState('addons-docs-addons-docs-examples-button--primary');
  const [heights, setHeights] = useState<[number, number]>([0, 0]);

  useEffect(() => {
    const iframes = containerRef.current?.querySelectorAll('iframe');
    if (!iframes?.length) {
      return undefined;
    }

    const cleanups = Array.from(iframes).map((iframe, index) =>
      observeIframeResize({
        iframe,
        targetWindow: window,
        requestTargetOrigin: window.location.origin,
        requireSameOrigin: true,
        onResize: ({ height }) => {
          setHeights((current) => {
            const next = [...current] as [number, number];
            next[index] = Math.ceil(height);
            return next;
          });
        },
      })
    );

    return () => cleanups.forEach((cleanup) => cleanup());
  }, [storyId]);

  const src = `/iframe.html?id=${storyId}&viewMode=story&docsResize=true`;

  return (
    <div ref={containerRef}>
      <button type="button" onClick={() => setScale(2)}>
        Zoom in
      </button>
      <button type="button" onClick={() => setScale(1)}>
        Reset zoom
      </button>
      <button
        type="button"
        onClick={() => {
          setHeights([0, 0]);
          setStoryId((current) =>
            current === 'addons-docs-examples-button--primary'
              ? 'addons-docs-addons-docs-examples-button--secondary'
              : 'addons-docs-examples-button--primary'
          );
        }}
      >
        Switch story
      </button>
      <output data-testid="first-height">{heights[0]}</output>
      <output data-testid="second-height">{heights[1]}</output>
      <IFrame
        key={`first-${storyId}`}
        id={`docs-iframe-first-${storyId}`}
        title="First Docs iframe"
        src={src}
        allowFullScreen
        scale={scale}
        style={{ width: 320, height: 300, border: 0 }}
      />
      <IFrame
        key={`second-${storyId}`}
        id={`docs-iframe-second-${storyId}`}
        title="Second Docs iframe"
        src={src}
        allowFullScreen
        scale={scale}
        style={{ width: 320, height: 300, border: 0 }}
      />
    </div>
  );
};

const createPreparedStory = (id: string, name: string) =>
  ({ id, name, parameters: {} }) as unknown as PreparedStory;

const AutoResizeDocsStoryHarness = () => {
  const [story, setStory] = useState(() =>
    createPreparedStory('addons-docs-examples-button--primary', 'Primary Button')
  );
  const [scale, setScale] = useState(1);

  return (
    <ZoomContext.Provider value={{ scale }}>
      <button type="button" onClick={() => setScale((current) => (current === 1 ? 2 : 1))}>
        Toggle zoom
      </button>
      <button
        type="button"
        onClick={() =>
          setStory(createPreparedStory('addons-docs-examples-button--secondary', 'Secondary Button'))
        }
      >
        Switch Docs story
      </button>
      <DocsStory story={story} inline={false} height="100px" autoResize primary={false} />
    </ZoomContext.Provider>
  );
};

const FixedHeightDocsStoryHarness = () => (
  <DocsStory
    story={createPreparedStory('addons-docs-examples-button--primary', 'Fixed-height Button')}
    inline={false}
    height="300px"
    autoResize={false}
    primary={false}
  />
);

const meta = {
  title: 'IFrame resize lifecycle',
  component: IFrameResizeLifecycle,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof IFrameResizeLifecycle>;

export default meta;

type Story = StoryObj<typeof meta>;

export const DocsStoryBlockAutoResizesTest: Story = {
  render: () => <AutoResizeDocsStoryHarness />,
};

export const DocsStoryBlockFixedHeightTest: Story = {
  render: () => <FixedHeightDocsStoryHarness />,
};

export const MultipleFramesResizeIndependentlyTest: Story = {
  render: () => <IFrameResizeLifecycle />,
};

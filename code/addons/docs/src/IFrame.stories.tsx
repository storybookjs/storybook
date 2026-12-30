import React, { useEffect, useRef, useState } from 'react';

import { observeIframeResize } from 'storybook/internal/iframe-resize';
import type { PreparedStory } from 'storybook/internal/types';

import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { IFrame } from './blocks/components/IFrame.tsx';
import { Story as DocsStory } from './blocks/components/Story.tsx';
import { ZoomContext } from './blocks/components/ZoomContext.ts';

const IFrameZoomHarness = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [storyId, setStoryId] = useState('examples-button--primary');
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
            current === 'examples-button--primary'
              ? 'examples-button--secondary'
              : 'examples-button--primary'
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
    createPreparedStory('examples-button--primary', 'Primary Button')
  );
  const [scale, setScale] = useState(1);

  return (
    <ZoomContext.Provider value={{ scale }}>
      <button
        type="button"
        onClick={() => setScale((current) => (current === 1 ? 2 : 1))}
      >
        Toggle zoom
      </button>
      <button
        type="button"
        onClick={() =>
          setStory(createPreparedStory('examples-button--secondary', 'Secondary Button'))
        }
      >
        Switch Docs story
      </button>
      <DocsStory story={story} inline={false} height="100px" autoResize primary={false} />
    </ZoomContext.Provider>
  );
};

const IFrameResizeLifecycle = () => <IFrameZoomHarness />;

const FixedHeightDocsStoryHarness = () => (
  <DocsStory
    story={createPreparedStory('examples-button--primary', 'Fixed-height Button')}
    inline={false}
    height="300px"
    autoResize={false}
    primary={false}
  />
);

const meta = {
  title: 'Docs/IFrame resize lifecycle',
  component: IFrameResizeLifecycle,
  // These stories load the internal /iframe.html preview and are covered by Playwright E2E.
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof IFrameResizeLifecycle>;

export default meta;

type Story = StoryObj<typeof meta>;

export const DocsStoryBlockAutoResizes: Story = {
  render: () => <AutoResizeDocsStoryHarness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    let iframe = canvas.getByTitle('Primary Button') as HTMLIFrameElement;
    let container = iframe.closest('[data-testid="docs-story-iframe-container"]') as HTMLElement;

    await waitFor(() => {
      expect(iframe.contentDocument?.getElementById('storybook-root')).toBeTruthy();
      expect(container.style.height).not.toBe('');
    });

    const root = iframe.contentDocument!.getElementById('storybook-root')!;
    const content = iframe.contentDocument!.createElement('div');
    content.style.width = '280px';
    content.style.height = '360px';
    root.appendChild(content);

    await waitFor(() => {
      expect(Number.parseInt(container.style.height, 10)).toBeGreaterThan(300);
    });

    await userEvent.click(canvas.getByRole('button', { name: 'Toggle zoom' }));
    await waitFor(() => {
      expect(iframe.contentDocument!.body.style.transform).toBe('scale(0.5)');
    });

    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
    const heightBeforeResize = Number.parseInt(container.style.height, 10);
    content.style.height = '480px';
    await waitFor(() => {
      expect(Number.parseInt(container.style.height, 10)).toBeGreaterThan(heightBeforeResize);
    });

    await userEvent.click(canvas.getByRole('button', { name: 'Toggle zoom' }));
    await waitFor(() => {
      expect(iframe.contentDocument!.body.style.transform).toBe('');
    });

    const heightBeforeShrink = Number.parseInt(container.style.height, 10);
    expect(heightBeforeShrink).toBeGreaterThan(300);
    content.style.height = '80px';
    await waitFor(() => {
      expect(Number.parseInt(container.style.height, 10)).toBeLessThan(heightBeforeShrink);
    });

    const previousWindow = iframe.contentWindow;
    await userEvent.click(canvas.getByRole('button', { name: 'Switch Docs story' }));

    await waitFor(() => {
      iframe = canvas.getByTitle('Secondary Button') as HTMLIFrameElement;
      container = iframe.closest('[data-testid="docs-story-iframe-container"]') as HTMLElement;
      expect(iframe.contentDocument?.getElementById('storybook-root')).toBeTruthy();
      expect(container.style.height).not.toBe('100px');
    });

    const heightAfterStorySwitch = container.style.height;
    window.dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({ context: 'iframe.resize', width: 240, height: 999 }),
        source: previousWindow,
        origin: window.location.origin,
      })
    );
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(container.style.height).toBe(heightAfterStorySwitch);

    const replacementRoot = iframe.contentDocument!.getElementById('storybook-root')!;
    const lazyImage = iframe.contentDocument!.createElement('img');
    lazyImage.loading = 'lazy';
    lazyImage.src =
      'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="240" height="220"%3E%3Crect width="240" height="220" fill="red"/%3E%3C/svg%3E';
    const previousHeight = Number.parseInt(container.style.height, 10);
    replacementRoot.appendChild(lazyImage);

    await waitFor(() => {
      expect(lazyImage.complete).toBe(true);
      expect(lazyImage.naturalHeight).toBe(220);
      expect(Number.parseInt(container.style.height, 10)).toBeGreaterThan(previousHeight);
    });

    content.remove();
  },
};

export const DocsStoryBlockFixedHeight: Story = {
  render: () => <FixedHeightDocsStoryHarness />,
  play: async ({ canvasElement }) => {
    const iframe = within(canvasElement).getByTitle('Fixed-height Button') as HTMLIFrameElement;
    const container = iframe.closest('[data-testid="docs-story-iframe-container"]') as HTMLElement;

    await waitFor(() => {
      expect(iframe.contentDocument?.getElementById('storybook-root')).toBeTruthy();
      expect(container.style.height).toBe('300px');
    });

    if (!iframe.contentWindow) {
      throw new Error('The fixed-height Docs iframe did not finish loading');
    }

    window.dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({ context: 'iframe.resize', width: 320, height: 999 }),
        source: iframe.contentWindow,
        origin: window.location.origin,
      })
    );
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    expect(container.style.height).toBe('300px');
  },
};

export const MultipleFramesResizeIndependently: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = canvas.getByTitle('First Docs iframe') as HTMLIFrameElement;
    const second = canvas.getByTitle('Second Docs iframe') as HTMLIFrameElement;

    await waitFor(() => {
      expect(first.contentDocument?.getElementById('storybook-root')).toBeTruthy();
      expect(second.contentDocument?.getElementById('storybook-root')).toBeTruthy();
    });

    const firstRoot = first.contentDocument?.getElementById('storybook-root');
    const secondRoot = second.contentDocument?.getElementById('storybook-root');
    if (!firstRoot || !secondRoot || !first.contentWindow || !second.contentWindow) {
      throw new Error('Both Docs iframes must load before the resize test runs');
    }

    const firstContent = first.contentDocument!.createElement('div');
    firstContent.style.width = '240px';
    firstContent.style.height = '360px';
    firstRoot.appendChild(firstContent);

    const secondContent = second.contentDocument!.createElement('div');
    secondContent.style.width = '240px';
    secondContent.style.height = '280px';
    secondRoot.appendChild(secondContent);

    await waitFor(() => {
      expect(Number(canvas.getByTestId('first-height').textContent)).toBeGreaterThan(300);
      expect(Number(canvas.getByTestId('second-height').textContent)).toBeGreaterThan(200);
    });

    const firstBody = first.contentDocument!.body;
    const secondBody = second.contentDocument!.body;
    firstBody.style.setProperty('width', '600px', 'important');
    firstBody.style.height = '600px';
    firstBody.style.transform = 'translateX(10px)';
    firstBody.style.transformOrigin = 'center';

    await userEvent.click(canvas.getByRole('button', { name: 'Zoom in' }));

    await waitFor(() => {
      expect(firstBody.style.width).toBe('200%');
      expect(firstBody.style.height).toBe('200%');
      expect(firstBody.style.transform).toBe('scale(0.5)');
      expect(secondBody.style.transform).toBe('scale(0.5)');
    });
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
    const secondHeightBeforeFirstGrowth = Number(canvas.getByTestId('second-height').textContent);

    const firstHeightBeforeGrowth = Number(canvas.getByTestId('first-height').textContent);
    firstContent.style.height = '480px';
    await waitFor(() => {
      expect(Number(canvas.getByTestId('first-height').textContent)).toBeGreaterThan(
        firstHeightBeforeGrowth
      );
      expect(Number(canvas.getByTestId('second-height').textContent)).toBe(
        secondHeightBeforeFirstGrowth
      );
    });

    const oldFirstWindow = first.contentWindow;
    await userEvent.click(canvas.getByRole('button', { name: 'Reset zoom' }));

    await waitFor(() => {
      expect(firstBody.style.getPropertyValue('width')).toBe('600px');
      expect(firstBody.style.getPropertyPriority('width')).toBe('important');
      expect(firstBody.style.height).toBe('600px');
      expect(firstBody.style.transform).toBe('translateX(10px)');
      expect(firstBody.style.transformOrigin).toBe('center');
    });

    await userEvent.click(canvas.getByRole('button', { name: 'Switch story' }));
    const intermediateFirst = canvas.getByTitle('First Docs iframe') as HTMLIFrameElement;
    const intermediateWindow = intermediateFirst.contentWindow;
    await userEvent.click(canvas.getByRole('button', { name: 'Switch story' }));

    let replacementFirst: HTMLIFrameElement | undefined;
    await waitFor(() => {
      replacementFirst = canvas.getByTitle('First Docs iframe') as HTMLIFrameElement;
      expect(replacementFirst).not.toBe(first);
      expect(replacementFirst).not.toBe(intermediateFirst);
      expect(replacementFirst.contentDocument?.getElementById('storybook-root')).toBeTruthy();
      expect(Number(canvas.getByTestId('first-height').textContent)).toBeGreaterThan(0);
    });

    if (!replacementFirst) {
      throw new Error('The replacement Docs iframe did not mount');
    }

    const heightAfterRapidSwitch = canvas.getByTestId('first-height').textContent;
    for (const staleWindow of [oldFirstWindow, intermediateWindow]) {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: JSON.stringify({ context: 'iframe.resize', width: 240, height: 999 }),
          source: staleWindow,
          origin: window.location.origin,
        })
      );
    }
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(canvas.getByTestId('first-height').textContent).toBe(heightAfterRapidSwitch);

    const replacementRoot = replacementFirst.contentDocument!.getElementById(
      'storybook-root'
    )!;
    const lazyImage = replacementFirst.contentDocument!.createElement('img');
    lazyImage.loading = 'lazy';
    lazyImage.src =
      'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="240" height="220"%3E%3Crect width="240" height="220" fill="red"/%3E%3C/svg%3E';
    const heightBeforeImage = Number(canvas.getByTestId('first-height').textContent);
    replacementRoot.appendChild(lazyImage);

    await waitFor(() => {
      expect(lazyImage.complete).toBe(true);
      expect(lazyImage.naturalHeight).toBe(220);
      expect(Number(canvas.getByTestId('first-height').textContent)).toBeGreaterThan(
        heightBeforeImage
      );
    });

    const heightBeforeLazyComponent = Number(canvas.getByTestId('first-height').textContent);
    const lazyComponent = replacementFirst.contentDocument!.createElement('section');
    lazyComponent.style.width = '240px';
    lazyComponent.style.height = '140px';
    lazyComponent.textContent = 'Delayed component content';
    requestAnimationFrame(() => {
      requestAnimationFrame(() => replacementRoot.appendChild(lazyComponent));
    });

    await waitFor(() => {
      expect(Number(canvas.getByTestId('first-height').textContent)).toBeGreaterThan(
        heightBeforeLazyComponent
      );
    });

    firstContent.remove();
    secondContent.remove();
  },
};


/** Dedicated fixtures for the internal Playwright suite (not Vitest's isolated browser server). */
export const DocsStoryBlockAutoResizesTest: Story = {
  render: () => <AutoResizeDocsStoryHarness />,
};

export const DocsStoryBlockFixedHeightTest: Story = {
  render: () => <FixedHeightDocsStoryHarness />,
};

export const MultipleFramesResizeIndependentlyTest: Story = {
  render: () => <IFrameResizeLifecycle />,
};

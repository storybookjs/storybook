import React from 'react';

import type { Channel } from 'storybook/internal/channels';
import {
  RESET_STORY_ARGS,
  STORY_ARGS_UPDATED,
  UPDATE_STORY_ARGS,
} from 'storybook/internal/core-events';
import type { StoryContext } from 'storybook/internal/csf';
import type { ModuleExport, RenderContextCallbacks, WebRenderer } from 'storybook/internal/types';

import type { Meta, ReactRenderer, StoryObj } from '@storybook/react-vite';

import type { PreviewWeb } from 'storybook/preview-api';
import { expect, waitFor, within } from 'storybook/test';

import type { DocsContextProps } from '../blocks';
import * as ButtonStories from '../examples/Button.stories';
import type { StoryProps } from './Story';
import { Story as StoryComponent, StorySkeleton } from './Story';

const preview = (window as any).__STORYBOOK_PREVIEW__ as PreviewWeb<ReactRenderer>;
const channel = (window as any).__STORYBOOK_ADDONS_CHANNEL__ as Channel;
const renderStoryToElement = preview.renderStoryToElement.bind(preview);

type OmitStory<P> = P extends unknown ? Omit<P, 'story'> : never;

type ExtendedStoryProps = OmitStory<StoryProps> & {
  storyExport: ModuleExport;
};

const meta = {
  // @ts-expect-error getting too complex with props
  component: StoryComponent,
  parameters: {
    layout: 'fullscreen',
    relativeCsfPaths: ['../examples/Button.stories'],
  },
  globals: { sb_theme: 'light' },
  args: {
    height: '100px',
    primary: false,
    // NOTE: the real story arg is a PreparedStory, which we'll get in the render function below
    storyExport: ButtonStories.Primary as any,
  },
  render({ storyExport, ...args }, { loaded }) {
    const docsContext = loaded.docsContext as DocsContextProps;
    const resolved = docsContext.resolveOf(storyExport, ['story']);
    // @ts-expect-error getting too complex with props
    return <StoryComponent {...args} story={resolved.story} />;
  },
} satisfies Meta<ExtendedStoryProps>;
export default meta;

type Story = StoryObj<Meta<ExtendedStoryProps>>;

export const Loading = {
  globals: { sb_theme: 'side-by-side' },
  render: () => <StorySkeleton />,
};

export const Inline: Story = {
  args: {
    inline: true,
    // @ts-expect-error getting too complex with props
    autoplay: false,
    forceInitialArgs: false,
    renderStoryToElement,
  },
};

export const InlineError: Story = {
  args: {
    storyExport: ButtonStories.ErrorStory,
    inline: true,
    // @ts-expect-error getting too complex with props
    autoplay: false,
    forceInitialArgs: false,
    renderStoryToElement,
  },
};

let errorRecoveryCallbacks: RenderContextCallbacks<ReactRenderer> | undefined;

const renderStoryWithCallbacks: DocsContextProps<ReactRenderer>['renderStoryToElement'] = (
  _story,
  element,
  callbacks
) => {
  errorRecoveryCallbacks = callbacks;
  element.textContent = 'Story content';
  return async () => {};
};

export const InlineErrorRecovery: Story = {
  args: {
    inline: true,
    // @ts-expect-error getting too complex with props
    autoplay: false,
    forceInitialArgs: false,
    renderStoryToElement: renderStoryWithCallbacks,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('Story content');

    errorRecoveryCallbacks?.showException(new Error('Story failed'));
    await canvas.findByText(/Story failed/);
    await expect(canvas.getByText('Story content').getBoundingClientRect().width).toBeGreaterThan(
      0
    );

    errorRecoveryCallbacks?.showMain();
    await waitFor(() => expect(canvas.getByText('Story content')).toBeVisible());
    await expect(canvas.queryByText(/Story failed/)).not.toBeInTheDocument();
  },
};

export const IFrame: Story = {
  name: 'IFrame',
  args: {
    inline: false,
  },
};

export const IFrameAutoResize: Story = {
  name: 'IFrame auto-resize',
  args: {
    inline: false,
    autoResize: true,
  },
  play: async ({ canvasElement }) => {
    const iframe = canvasElement.querySelector('iframe');
    const container = canvasElement.querySelector(
      '[data-testid="docs-story-iframe-container"]'
    ) as HTMLElement | null;

    await waitFor(() => {
      expect(iframe).toBeTruthy();
      expect(container).toBeTruthy();
      expect(iframe?.getAttribute('src')).toContain('docsResize=true');
      expect(iframe?.getAttribute('src')).not.toContain('embed=true');
      expect(iframe?.contentDocument?.getElementById('storybook-root')).toBeTruthy();
      // Default zoom must not add a transform to the body: that would change the
      // containing block for fixed-position story content.
      expect(iframe?.contentDocument?.body.style.transform).toBe('');
    });

    if (!iframe?.contentWindow || !container) {
      throw new Error('The auto-resize iframe did not finish loading');
    }

    // Wait for the first legitimate measurement before checking that a forged
    // resize message cannot change the container height.
    await waitFor(() => {
      expect(container.style.height).not.toBe('100px');
    });

    const heightBeforeUntrustedMessage = container.style.height;
    window.dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({ context: 'iframe.resize', width: 320, height: 999 }),
        source: iframe.contentWindow,
        origin: 'https://untrusted.example',
      })
    );
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
    expect(container.style.height).toBe(heightBeforeUntrustedMessage);

    const storyRoot = iframe.contentDocument?.getElementById('storybook-root');
    const content = iframe.contentDocument?.createElement('div');
    if (!storyRoot || !content) {
      throw new Error('The auto-resize iframe did not finish loading');
    }

    content.style.width = '320px';
    content.style.height = '360px';
    storyRoot.appendChild(content);

    await waitFor(() => {
      expect(Number.parseInt(container.style.height, 10)).toBeGreaterThan(300);
    });

    content.style.height = '80px';
    await waitFor(() => {
      expect(Number.parseInt(container.style.height, 10)).toBeLessThan(300);
    });

    content.remove();
  },
};

export const IFrameAutoResizeInlineLineHeight: Story = {
  name: 'IFrame auto-resize inline line height',
  args: {
    inline: false,
    autoResize: true,
  },
  play: async ({ canvasElement }) => {
    const iframe = canvasElement.querySelector('iframe');
    const container = canvasElement.querySelector(
      '[data-testid="docs-story-iframe-container"]'
    ) as HTMLElement | null;

    await waitFor(() => {
      expect(iframe?.contentDocument?.getElementById('storybook-root')).toBeTruthy();
      expect(container).toBeTruthy();
    });

    const root = iframe?.contentDocument?.getElementById('storybook-root');
    if (!root || !container) {
      throw new Error('The inline line-height iframe did not finish loading');
    }

    const iframeDocument = iframe!.contentDocument!;
    // Reproduce the centered Docs layout: the root is capped to the iframe
    // viewport even though its inline line box and padding can overflow it.
    iframeDocument.body.style.display = 'flex';
    iframeDocument.body.style.alignItems = 'center';
    iframeDocument.body.style.minHeight = '100vh';
    root.style.boxSizing = 'border-box';
    root.style.padding = '16px';
    root.style.maxHeight = '100%';
    root.style.margin = 'auto';
    root.replaceChildren();

    const inline = iframeDocument.createElement('span');
    inline.style.lineHeight = '80px';
    inline.textContent = 'Label';
    root.appendChild(inline);

    await waitFor(() => {
      const measuredHeight = Number.parseInt(container.style.height, 10);
      expect(measuredHeight).toBeGreaterThanOrEqual(112);
      expect(iframeDocument.documentElement.scrollHeight).toBeLessThanOrEqual(
        measuredHeight + 1
      );
    });
  },
};

export const IFrameFixedHeight: Story = {
  name: 'IFrame fixed height',
  args: {
    inline: false,
    height: '300px',
    autoResize: false,
  },
  play: async ({ canvasElement }) => {
    const iframe = canvasElement.querySelector('iframe');
    const container = canvasElement.querySelector(
      '[data-testid="docs-story-iframe-container"]'
    ) as HTMLElement | null;

    await waitFor(() => {
      expect(container?.style.height).toBe('300px');
      expect(iframe?.contentDocument?.getElementById('storybook-root')).toBeTruthy();
    });

    if (!iframe?.contentWindow || !container) {
      throw new Error('The fixed-height iframe did not finish loading');
    }

    window.dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({ context: 'iframe.resize', width: 320, height: 999 }),
        source: iframe.contentWindow,
        origin: window.location.origin,
      })
    );
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });

    expect(container.style.height).toBe('300px');
  },
};

export const ForceInitialArgs = {
  args: {
    storyExport: ButtonStories.Primary,
    inline: true,
    autoplay: true,
    forceInitialArgs: true,
    renderStoryToElement,
  },
  parameters: {
    chromatic: { disableSnapshot: true },
  },
  // test that it ignores updated args by emitting an arg update and assert that it isn't reflected in the DOM
  play: async ({ args, canvasElement, loaded }: StoryContext<WebRenderer>) => {
    const docsContext = loaded.docsContext as DocsContextProps;
    const resolved = docsContext.resolveOf(args.storyExport, ['story']);

    await within(canvasElement).findByText(/Button/);

    const updatedPromise = new Promise<void>((resolve) => {
      channel.once(STORY_ARGS_UPDATED, resolve);
    });
    await channel.emit(UPDATE_STORY_ARGS, {
      storyId: resolved.story.id,
      updatedArgs: { label: 'Updated' },
    });
    await updatedPromise;
    await within(canvasElement).findByText(/Button/);

    await channel.emit(RESET_STORY_ARGS, { storyId: resolved.story.id });
    await new Promise<void>((resolve) => {
      channel.once(STORY_ARGS_UPDATED, resolve);
    });
  },
};

export const Autoplay: Story = {
  args: {
    storyExport: ButtonStories.Clicking,
    inline: true,
    // @ts-expect-error getting too complex with props
    autoplay: true,
    renderStoryToElement,
  },
};

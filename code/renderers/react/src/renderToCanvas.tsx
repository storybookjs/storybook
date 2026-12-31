import type { FC } from 'react';
import React, { Fragment, Component as ReactComponent, StrictMode } from 'react';

import type { RenderContext } from 'storybook/internal/types';

import { getAct } from './act-compat.ts';
import type { ReactRenderer, StoryContext } from './types.ts';

const { FRAMEWORK_OPTIONS } = globalThis;

class ErrorBoundary extends ReactComponent<{
  showException: (err: Error) => void;
  showMain: () => void;
  children?: React.ReactNode;
}> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidMount() {
    this.showMainUnlessErrored();
  }

  componentDidUpdate() {
    this.showMainUnlessErrored();
  }

  componentDidCatch(err: Error) {
    const { showException } = this.props;
    // message partially duplicates stack, strip it
    showException(err);
  }

  showMainUnlessErrored() {
    const { hasError } = this.state;
    const { showMain } = this.props;
    if (!hasError) {
      showMain();
    }
  }

  render() {
    const { hasError } = this.state;
    const { children } = this.props;

    return hasError ? null : children;
  }
}

const Wrapper = FRAMEWORK_OPTIONS?.strictMode ? StrictMode : Fragment;

const actQueue: (() => Promise<void>)[] = [];
let isActing = false;

// Part of the story subtree's React key, so a new one replaces the subtree (see renderToCanvas).
const storyKeys = new WeakMap<ReactRenderer['canvasElement'], number>();

const renewStoryKey = (canvasElement: ReactRenderer['canvasElement']) =>
  storyKeys.set(canvasElement, (storyKeys.get(canvasElement) ?? 0) + 1);

const processActQueue = async () => {
  if (isActing || actQueue.length === 0) {
    return;
  }

  isActing = true;
  const actTask = actQueue.shift();
  if (actTask) {
    await actTask();
  }
  isActing = false;
  processActQueue();
};

export async function renderToCanvas(
  {
    storyContext,
    unboundStoryFn,
    showMain,
    showException,
    forceRemount,
  }: RenderContext<ReactRenderer>,
  canvasElement: ReactRenderer['canvasElement']
) {
  const { renderElement, unmountElement } = await import('./react-dom-client.tsx');
  const Story = unboundStoryFn as FC<StoryContext<ReactRenderer>>;

  const isPortableStory = storyContext.parameters.__isPortableStory;

  // On forceRemount we need React to recreate the component instances for the story run
  // (not the case when we change args or globals however), see:
  // https://github.com/storybookjs/react-storybook/issues/81
  // Instead of unmounting the whole root — which empties the document between two renders and
  // makes the browser clamp the scroll position to 0 (#22057) — we give the story subtree a
  // fresh key per remount, so React replaces it within a single commit.
  if (forceRemount) {
    if (isPortableStory) {
      // Portable stories render without the keyed ErrorBoundary below, so a full unmount is
      // still the way to guarantee fresh component instances.
      unmountElement(canvasElement);
    } else {
      renewStoryKey(canvasElement);
    }
  }

  const content = isPortableStory ? (
    <Story {...storyContext} />
  ) : (
    <ErrorBoundary
      key={`${storyContext.id}-${storyKeys.get(canvasElement) ?? 0}`}
      showMain={showMain}
      showException={(err) => {
        // An ErrorBoundary that caught an error renders nothing until it is replaced.
        renewStoryKey(canvasElement);
        showException(err);
      }}
    >
      <Story {...storyContext} />
    </ErrorBoundary>
  );

  // For React 15, StrictMode & Fragment doesn't exists.
  const element = Wrapper ? <Wrapper>{content}</Wrapper> : content;

  // Disable act in docs, see:
  // https://github.com/storybookjs/storybook/issues/30356
  const act = await getAct({ disableAct: storyContext.viewMode === 'docs' });
  await new Promise<void>(async (resolve, reject) => {
    actQueue.push(async () => {
      try {
        await act(async () => {
          await renderElement(element, canvasElement, storyContext?.parameters?.react?.rootOptions);
        });
        resolve();
      } catch (e) {
        reject(e);
      }
    });
    processActQueue();
  });

  return async () => {
    // An async callback keeps the act environment enabled until React finishes all queued work.
    await act(async () => {
      unmountElement(canvasElement);
    });
  };
}

import type { FC } from 'react';
import React, { Fragment, Component as ReactComponent, StrictMode } from 'react';

import type { RenderContext } from 'storybook/internal/types';

import { getAct } from './act-compat.ts';
import type { ReactRenderer, StoryContext } from './types.ts';

const { FRAMEWORK_OPTIONS } = globalThis;

/** The renders made of code typed for a story, by what they hand an error of that code to. */
export const typedRenders = new WeakMap<object, (error: unknown) => void>();

type ErrorBoundaryProps = {
  showException: (err: Error) => void;
  showMain: () => void;
  // The render that draws the story: its file's, or one of code typed for it.
  render: unknown;
  children?: React.ReactNode;
};

type ErrorBoundaryState = {
  hasError: boolean;
  render: unknown;
  mount: number;
  // Whether the render was drawn afresh once since it took over.
  retried: boolean;
};

class ErrorBoundary extends ReactComponent<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    render: this.props.render,
    mount: 0,
    retried: false,
  };

  // What was drawn last, and by which render.
  private drawn?: { render: unknown; children: React.ReactNode };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  // Another render, of code typed for the story or its file's again, is drawn.
  static getDerivedStateFromProps({ render }: ErrorBoundaryProps, state: ErrorBoundaryState) {
    return render === state.render ? null : { render, hasError: false, retried: false };
  }

  componentDidMount() {
    const { hasError } = this.state;
    const { showMain } = this.props;
    if (!hasError) {
      showMain();
    }
    this.keepDrawn();
  }

  componentDidUpdate() {
    this.keepDrawn();
  }

  componentDidCatch(err: Error) {
    const { render, showException } = this.props;
    const { retried } = this.state;
    // Another render is drawn in place of the one before, as an edit of its file is, and keeps
    // what stays the same. One that calls other hooks cannot be: it is drawn afresh once.
    if (this.drawn && this.drawn.render !== render && !retried) {
      this.setState(({ mount }) => ({ hasError: false, mount: mount + 1, retried: true }));
      return;
    }
    const onError = typedRenders.get(render as object);
    if (onError) {
      onError(err);
    } else {
      // message partially duplicates stack, strip it
      showException(err);
    }
  }

  private keepDrawn() {
    const { render, children } = this.props;
    const { hasError } = this.state;
    if (!hasError) {
      this.drawn = { render, children };
    }
  }

  // Typed code that throws shows what was drawn before, drawn afresh as React draws what a boundary
  // holds after an error, until the preview draws the story by the render before.
  render() {
    const { hasError, mount } = this.state;
    const { render, children } = this.props;
    const typed = typedRenders.has(render as object);
    return (
      <Fragment key={mount}>{!hasError ? children : typed ? this.drawn?.children : null}</Fragment>
    );
  }
}

const Wrapper = FRAMEWORK_OPTIONS?.strictMode ? StrictMode : Fragment;

const actQueue: (() => Promise<void>)[] = [];
let isActing = false;

// Tracks how many times each canvas element was force-remounted, so the story subtree below
// can be given a fresh key per remount (see the forceRemount comment in renderToCanvas).
const remountCounts = new WeakMap<ReactRenderer['canvasElement'], number>();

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
      remountCounts.set(canvasElement, (remountCounts.get(canvasElement) ?? 0) + 1);
    }
  }

  const content = isPortableStory ? (
    <Story {...storyContext} />
  ) : (
    <ErrorBoundary
      key={`${storyContext.id}-${remountCounts.get(canvasElement) ?? 0}`}
      showMain={showMain}
      showException={showException}
      render={storyContext.originalStoryFn}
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

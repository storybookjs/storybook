/** @jsx h */
import type { ArgsStoryFn, RenderContext } from 'storybook/internal/types';

import * as preact from 'preact';

import type { PreactRenderer, StoryFnPreactReturnType } from './types.ts';

const { h } = preact;

export const render: ArgsStoryFn<PreactRenderer> = (args, context) => {
  const { id, component: Component } = context;
  if (!Component) {
    throw new Error(
      `Unable to render story ${id} as the component annotation is missing from the default export`
    );
  }

  return h(Component, args);
};

function preactRender(story: StoryFnPreactReturnType | null, canvasElement: Element): void {
  preact.render(story, canvasElement);
}

export function renderToCanvas(
  { unboundStoryFn, storyContext, showMain, forceRemount }: RenderContext<PreactRenderer>,
  canvasElement: PreactRenderer['canvasElement']
) {
  if (forceRemount) {
    preactRender(null, canvasElement);
  }

  showMain();

  // `unboundStoryFn` is stable per story, so Preact updates the story in place.
  preactRender(preact.h(unboundStoryFn, storyContext), canvasElement);

  return () => preactRender(null, canvasElement);
}

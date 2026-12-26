import type { ArgsStoryFn, RenderContext } from 'storybook/internal/types';

import { simulateDOMContentLoaded, simulatePageLoad } from 'storybook/preview-api';
import { dedent } from 'ts-dedent';

import type { HtmlRenderer } from './types.ts';

export const render: ArgsStoryFn<HtmlRenderer> = (args, context) => {
  const { id, component: Component } = context;

  if (typeof Component === 'string') {
    let output = Component;
    Object.keys(args).forEach((key) => {
      output = output.replace(`{{${key}}}`, args[key]);
    });
    return output;
  }
  if (Component instanceof HTMLElement) {
    const output = Component.cloneNode(true) as HTMLElement;
    Object.keys(args).forEach((key) => {
      output.setAttribute(
        key,
        typeof args[key] === 'string' ? args[key] : JSON.stringify(args[key])
      );
    });

    return output;
  }
  if (typeof Component === 'function') {
    return Component(args, context);
  }

  console.warn(dedent`
    Storybook's HTML renderer only supports rendering DOM elements and strings.
    Received: ${Component}
  `);
  throw new Error(`Unable to render story ${id}`);
};

// The latest render of each canvas. Docs reuses the same canvas element for the next story without
// waiting for the previous teardown, so a late teardown must not clear what a newer render put there.
const latestRenders = new WeakMap<HtmlRenderer['canvasElement'], object>();

export function renderToCanvas(
  { storyFn, title, name, showMain, showError, forceRemount }: RenderContext<HtmlRenderer>,
  canvasElement: HtmlRenderer['canvasElement']
): () => void {
  const renderId = {};
  // Remove the story DOM when the story is closed, so it can't clash with e.g. ids on a docs page
  const teardown = () => {
    if (latestRenders.get(canvasElement) === renderId) {
      canvasElement.innerHTML = '';
    }
  };
  const element = storyFn();
  // Register ownership only after storyFn succeeds; a throwing storyFn must not evict the previous
  // render's claim, or its teardown would skip clearing the stale DOM it left behind.
  latestRenders.set(canvasElement, renderId);
  showMain();
  if (typeof element === 'string') {
    canvasElement.innerHTML = element;
    simulatePageLoad(canvasElement);
  } else if (element instanceof globalThis.Node) {
    if (canvasElement.firstChild !== element || forceRemount !== false) {
      canvasElement.innerHTML = '';
      canvasElement.appendChild(element);
      simulateDOMContentLoaded();
    }
  } else {
    showError({
      title: `Expecting an HTML snippet or DOM node from the story: "${name}" of "${title}".`,
      description: dedent`
        Did you forget to return the HTML snippet from the story?
        Use "() => <your snippet or node>" or when defining the story.
      `,
    });
  }
  return teardown;
}

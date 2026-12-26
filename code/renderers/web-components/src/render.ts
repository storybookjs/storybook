import type { ArgsStoryFn, RenderContext } from 'storybook/internal/types';

import { render as litRender } from 'lit';
// Keep `.js` extension to avoid issue with Webpack (related to export map?)
import { isTemplateResult } from 'lit/directive-helpers.js';
import { simulateDOMContentLoaded, simulatePageLoad } from 'storybook/preview-api';
import { dedent } from 'ts-dedent';

import { bindArgs } from './bind-args.ts';
import type { WebComponentsRenderer } from './types.ts';

/** With `docgenServer`, returns a DocumentFragment so scoped CSS part and state rules can precede the element. */
export const render: ArgsStoryFn<WebComponentsRenderer> = (args, context) => {
  const { id, component } = context;
  if (!component) {
    throw new Error(
      `Unable to render story ${id} as the component annotation is missing from the default export`
    );
  }

  const element = document.createElement(component);
  if (!globalThis.FEATURES?.docgenServer) {
    return Object.assign(element, args);
  }

  const styleRules = bindArgs(element, args);
  const fragment = document.createDocumentFragment();
  if (styleRules.length > 0) {
    // A prelude-less `@scope` limits rules to the `<style>`'s parent, and `:scope > style +` to the element right after it, so sibling instances and other stories stay unstyled.
    const style = document.createElement('style');
    style.textContent = `@scope {\n  ${styleRules.map((rule) => `:scope > style + ${rule}`).join('\n  ')}\n}`;
    fragment.append(style);
  }
  fragment.append(element);

  return fragment;
};

// The latest render of each canvas. Docs reuses the same canvas element for the next story without
// waiting for the previous teardown, so a late teardown must not clear what a newer render put there.
const latestRenders = new WeakMap<WebComponentsRenderer['canvasElement'], object>();

export function renderToCanvas(
  { storyFn, title, name, showMain, showError, forceRemount }: RenderContext<WebComponentsRenderer>,
  canvasElement: WebComponentsRenderer['canvasElement']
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
  if (isTemplateResult(element)) {
    // `render` stores the TemplateInstance in the Node and tries to update based on that.
    // Since we reuse `canvasElement` for all stories, remove the stored instance first.
    // But forceRemount means that it's the same story, so we want too keep the state in that case.
    if (forceRemount || !canvasElement.querySelector('[id="root-inner"]')) {
      canvasElement.innerHTML = '<div id="root-inner"></div>';
    }
    const renderTo = canvasElement.querySelector<HTMLElement>('[id="root-inner"]') as HTMLElement;

    litRender(element, renderTo);
    simulatePageLoad(canvasElement);
  } else if (typeof element === 'string') {
    canvasElement.innerHTML = element;
    simulatePageLoad(canvasElement);
  } else if (element instanceof globalThis.Node) {
    // Don't re-mount the element if it didn't change and neither did the story
    if (canvasElement.firstChild !== element || forceRemount) {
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

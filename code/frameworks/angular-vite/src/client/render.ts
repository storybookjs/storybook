import type { ArgsStoryFn, RenderContext } from 'storybook/internal/types';

import '@angular/compiler';

import { errorsOfTypedTemplates, typedRenders } from './renderFromCode.ts';
import { RendererFactory } from './renderer/RendererFactory.ts';
import type { AngularRenderer } from './types.ts';

export const rendererFactory = new RendererFactory();

export const render: ArgsStoryFn<AngularRenderer> = (props) => ({ props });

// Whether a typed template draws each canvas. A story without a template of its own keeps the one
// drawn before, so a swap between the story's own render and typed code draws it afresh.
const drawnTyped = new WeakMap<HTMLElement, boolean>();

export async function renderToCanvas(
  {
    storyFn,
    showMain,
    forceRemount,
    storyContext: { component, id: storyId, originalStoryFn },
  }: RenderContext<AngularRenderer>,
  element: HTMLElement
) {
  showMain();
  const typed = typedRenders.has(originalStoryFn);
  const swapped = typed !== (drawnTyped.get(element) ?? false);
  drawnTyped.set(element, typed);

  const renderer = await rendererFactory.getRendererInstance(element);

  await renderer
    .render({
      storyId,
      storyFnAngular: storyFn(),
      component,
      forced: !forceRemount && !swapped,
      targetDOMNode: element,
    })
    // Angular rejects the bootstrap with what it handed the ErrorHandler of a typed template.
    .catch((error) => {
      if (!errorsOfTypedTemplates.has(error)) {
        throw error;
      }
    });
}

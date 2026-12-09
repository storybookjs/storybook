import type { ArgsStoryFn, RenderContext } from 'storybook/internal/types';

import '@angular/compiler';

import { errorsOfTypedTemplates } from './renderFromCode.ts';
import { RendererFactory } from './renderer/RendererFactory.ts';
import type { AngularRenderer } from './types.ts';

export const rendererFactory = new RendererFactory();

export const render: ArgsStoryFn<AngularRenderer> = (props) => ({ props });

export async function renderToCanvas(
  {
    storyFn,
    showMain,
    forceRemount,
    storyContext: { component, id: storyId },
  }: RenderContext<AngularRenderer>,
  element: HTMLElement
) {
  showMain();

  const renderer = await rendererFactory.getRendererInstance(element);

  await renderer
    .render({
      storyId,
      storyFnAngular: storyFn(),
      component,
      forced: !forceRemount,
      targetDOMNode: element,
    })
    // Angular rejects the bootstrap with what it handed the ErrorHandler of a typed template.
    .catch((error) => {
      if (!errorsOfTypedTemplates.has(error)) {
        throw error;
      }
    });
}

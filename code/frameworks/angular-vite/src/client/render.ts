import type { ArgsStoryFn, RenderContext } from 'storybook/internal/types';

import '@angular/compiler';

import { errorsOfTypedTemplates, typedRenders } from './renderFromCode.ts';
import { templateValues } from './template-values.ts';
import { RendererFactory } from './renderer/RendererFactory.ts';
import type { AngularRenderer } from './types.ts';

export const rendererFactory = new RendererFactory();

export const render: ArgsStoryFn<AngularRenderer> = (props) => ({ props });

// Whether a typed template draws each canvas. A story without a template of its own keeps the one
// drawn before, so a swap between the story's own render and typed code draws it afresh.
const drawnTyped = new WeakMap<HTMLElement, boolean>();
// The typed template drawn on each canvas, with its skeleton.
const drawnTemplates = new WeakMap<HTMLElement, { template: string; skeleton: string }>();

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

  // Typed code is drawn with its literal values read from props, so that an edit of a value, typed
  // or written by a control, is drawn into the running app with what a reader did there: Angular
  // is handed the template it drew, which draws the values of the edit.
  const forced = !forceRemount && !swapped;
  const story = storyFn();
  const { declarations = [], imports = [] } = story.moduleMetadata ?? {};
  const valued =
    typed && typeof story.template === 'string'
      ? templateValues(story.template, [
          component,
          ...declarations.flat(Infinity),
          ...imports.flat(Infinity),
        ])
      : undefined;
  if (!valued) {
    drawnTemplates.delete(element);
  } else if (!forced || drawnTemplates.get(element)?.skeleton !== valued.skeleton) {
    drawnTemplates.set(element, valued);
  }

  await renderer
    .render({
      storyId,
      storyFnAngular: valued
        ? {
            ...story,
            template: drawnTemplates.get(element)?.template,
            props: { ...story.props, ...valued.values },
          }
        : story,
      component,
      forced,
      typed,
      targetDOMNode: element,
    })
    // Angular rejects the bootstrap with what it handed the ErrorHandler of a typed template.
    .catch((error) => {
      if (!errorsOfTypedTemplates.has(error)) {
        throw error;
      }
    });
}

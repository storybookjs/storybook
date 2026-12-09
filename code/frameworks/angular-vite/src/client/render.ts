import type { ArgsStoryFn, RenderContext } from 'storybook/internal/types';

import '@angular/compiler';
import { CommonModule } from '@angular/common';

import { errorsOfTypedTemplates, typedRenders } from './renderFromCode.ts';
import { templateValues } from './template-values.ts';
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

  // Typed code is drawn with its literal values read from props, so that an edit of a value, typed
  // or written by a control, is drawn into the running app with what a reader did there: Angular
  // keeps the app while the skeleton of the template stays the same.
  const story = storyFn();
  const { declarations = [], imports = [] } = story.moduleMetadata ?? {};
  const valued =
    typed && typeof story.template === 'string'
      ? templateValues(story.template, [
          // The renderer gives every story's template what CommonModule exports.
          CommonModule,
          component,
          ...declarations.flat(Infinity),
          ...imports.flat(Infinity),
        ])
      : undefined;
  await renderer
    .render({
      storyId,
      storyFnAngular: valued
        ? { ...story, template: valued.template, props: { ...story.props, ...valued.values } }
        : story,
      skeleton: valued?.skeleton,
      component,
      forced: !forceRemount && !swapped,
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

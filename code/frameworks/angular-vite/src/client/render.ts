import type { Args, ArgsStoryFn, RenderContext } from 'storybook/internal/types';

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
// The args each canvas was drawn with.
const drawnArgs = new WeakMap<HTMLElement, Args>();

const changed = (before: Args | undefined, after: Args) =>
  !before ||
  Object.keys({ ...before, ...after }).some((name) => !Object.is(before[name], after[name]));

export async function renderToCanvas(
  {
    storyFn,
    showMain,
    forceRemount,
    storyContext: { component, id: storyId, originalStoryFn, args = {} },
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
          component,
          ...declarations.flat(Infinity),
          ...imports.flat(Infinity),
        ])
      : undefined;
  // An app it keeps keeps the props the story made, which a reader may have changed (an open
  // panel, a model), and is given the values of the typed template only, unless an arg changed.
  const keptProps = valued && !changed(drawnArgs.get(element), args) ? valued.values : undefined;
  drawnArgs.set(element, args);
  await renderer
    .render({
      storyId,
      storyFnAngular: valued
        ? { ...story, template: valued.template, props: { ...story.props, ...valued.values } }
        : story,
      skeleton: valued?.skeleton,
      keptProps,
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

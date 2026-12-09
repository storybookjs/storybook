import type { Args, ArgsStoryFn, Globals, RenderContext } from 'storybook/internal/types';

import '@angular/compiler';
import { CommonModule } from '@angular/common';

import { errorsOfTypedTemplates, typedRenders } from './renderFromCode.ts';
import { templateValues } from './template-values.ts';
import { RendererFactory } from './renderer/RendererFactory.ts';
import type { AngularRenderer } from './types.ts';

export const rendererFactory = new RendererFactory();

export const render: ArgsStoryFn<AngularRenderer> = (props) => ({ props });

// The render, args and globals each canvas was drawn with. A story without a template of its own keeps
// the one drawn before, so a swap between the story's own render and typed code draws it afresh.
const drawnBy = new WeakMap<HTMLElement, { render: unknown; args: Args; globals: Globals }>();

const changed = (before: Args | undefined, after: Args) =>
  !before ||
  Object.keys({ ...before, ...after }).some((name) => !Object.is(before[name], after[name]));

export async function renderToCanvas(
  {
    storyFn,
    showMain,
    forceRemount,
    storyContext: { component, id: storyId, originalStoryFn, args = {}, globals = {} },
  }: RenderContext<AngularRenderer>,
  element: HTMLElement
) {
  showMain();
  const typed = typedRenders.has(originalStoryFn);
  const drawn = drawnBy.get(element);
  const swapped = typed !== typedRenders.has(drawn?.render as object);
  drawnBy.set(element, { render: originalStoryFn, args, globals });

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
  // An app it keeps keeps the props the story made, which a reader may have changed (an open
  // panel, a model), and is given only the values of the typed template, where an edit of the code
  // drew it: every edit makes a render of its own. A change of args, globals or loaded data, which
  // draws the same render again, or comes in one draw with an edit, gives the app all the props.
  const keptProps =
    valued &&
    drawn?.render !== originalStoryFn &&
    !changed(drawn?.args, args) &&
    !changed(drawn?.globals, globals)
      ? valued.values
      : undefined;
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

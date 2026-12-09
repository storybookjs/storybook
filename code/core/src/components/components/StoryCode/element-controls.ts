import type { ArgTypes, Args, Parameters, StoryId } from 'storybook/internal/types';

import type { CodeElement, CodeLanguage } from '../../../code-element/index.ts';
import type { mergeServiceArgTypes } from '../../../docs-tools/argTypes/docgenServiceArgTypes.ts';
import type { StoryComponentsService } from '../../../shared/open-service/services/story-components/definition.ts';
import type { useStoryCode } from './useStoryCode.ts';

export { codeLanguage } from '../../../code-element/index.ts';

// The control of a value that code writes out as what it is.
const PLAIN: Partial<Record<string, 'text' | 'number' | 'boolean'>> = {
  string: 'text',
  number: 'number',
  boolean: 'boolean',
};

// The element a story's controls are of: the one the caret is in, and else the first that is the
// story's `component`. `'args'` for a function of the story's args, which has their controls.
export function controlledElement(
  language: CodeLanguage,
  {
    code,
    at,
    component,
    takesArgs,
  }: { code: string; at?: number; component?: string; takesArgs: boolean }
): CodeElement | 'args' | undefined {
  if (takesArgs && language.takesArgs(code)) {
    return 'args';
  }
  return (
    (at === undefined ? undefined : language.elementAt(code, at)) ??
    language.firstElement(code, component) ??
    (component === undefined ? undefined : language.firstElement(code))
  );
}

// Hears the props of the component that the story files of the component `id` call `name`, now
// and when they change: its key changes with its props, and the names then say the new one. `name`
// is a tag, which finds its component as `language` finds one.
export function watchComponent(
  language: CodeLanguage,
  service: StoryComponentsService,
  id: string,
  name: string,
  onArgTypes: (argTypes: ArgTypes) => void
) {
  let key: string | undefined;
  let leaveComponent = () => {};
  const leaveNames = service.queries.storyComponents.subscribe({ id }, ({ data }) => {
    const found = data && language.component(name, Object.keys(data.components));
    const named = found === undefined ? undefined : data!.components[found];
    if (named === undefined || named === key) {
      return;
    }
    key = named;
    leaveComponent();
    leaveComponent = service.queries.storyComponent.subscribe({ key }, (component) => {
      if (component.data) {
        onArgTypes(component.data.argTypes);
      }
    });
  });
  return () => {
    leaveNames();
    leaveComponent();
  };
}

// The rows of an element and the value its tag gives each: the props of its component (`argTypes`)
// and what its tag writes, those named in `first` before the others. `inferRows` is what makes the
// rows of a story's args. `content` is the prop the content between its tags is given as. A prop its
// tag cannot give, as `gives` says, has a row without a control.
export function elementRows({
  element,
  argTypes,
  first,
  storyId,
  parameters,
  inferRows,
  content,
  gives = () => true,
}: {
  element: CodeElement;
  argTypes: ArgTypes | undefined;
  first: string[];
  storyId: StoryId;
  parameters: Parameters | undefined;
  inferRows: typeof mergeServiceArgTypes;
  content: string;
  gives?: CodeLanguage['gives'];
}): { rows: ArgTypes; args: Args } {
  const args: Args = {};
  for (const [prop, given] of Object.entries(element.props)) {
    if ('value' in given) {
      args[prop] = given.value;
    }
  }
  const inferred = inferRows({
    payload: undefined,
    storyId,
    // The code is what takes the props here, whether the story takes args or not.
    parameters: { ...parameters, __isArgsStory: true },
    initialArgs: args,
    customArgTypes: {
      ...Object.fromEntries(Object.keys(element.props).map((prop) => [prop, {}])),
      [content]: {},
      ...argTypes,
    },
  });
  const names = Object.keys(inferred);
  const rows = Object.fromEntries(
    [
      ...first.filter((name) => names.includes(name)),
      ...names.filter((n) => !first.includes(n)),
    ].map((name): [string, ArgTypes[string]] => {
      const row = inferred[name];
      const value = args[name];
      // A value the code says another way, such as a call, a function or JSX, has no control.
      // A slot is filled between the tags, which only the row of what stands there writes, and a
      // prop the dialect says no tag gives is given another way.
      const filled = (row.table?.category === 'slots' || !gives(name, row)) && name !== content;
      if (filled || (Object.hasOwn(element.props, name) && !Object.hasOwn(args, name))) {
        return [name, { ...row, control: { disable: true } }];
      }
      const asJson = !row.control || (row.control as { type?: string }).type === 'object';
      // Text between the tags is typed as text, whatever the component says its children are.
      const type = PLAIN[typeof value] ?? (name === content ? 'text' : undefined);
      return asJson && type ? [name, { ...row, control: { type } }] : [name, row];
    })
  );
  return { rows, args };
}

/** The story whose controls are asked for, as whoever shows its controls knows it. */
export interface ControlledStory {
  /** The story's component as its code names it, and its props as the story's controls have them. */
  component?: { name: string; argTypes: ArgTypes };
  parameters?: Parameters;
  /** Where the props of the other components the code names come from. */
  components?: StoryComponentsService;
  /** What makes the rows of the story's args, which makes those of an element too. */
  inferRows: typeof mergeServiceArgTypes;
}

/** The controls of the element `name`, to give the table in place of the story's own. */
export interface ElementControls {
  name: string;
  rows: ArgTypes;
  args: Args;
  updateArgs: (args: Args) => void;
}

// The controls of `code`, which is one of the forms of `fresh` while nobody typed in it, with the
// caret `at` a place of it. `first` are the props a control's write keeps first. `other` names the
// component whose props the rows still need, which `fetched` brings. `onWrite` hears what a control
// wrote, where its element starts, and the order its rows had.
export function elementControls(
  language: CodeLanguage,
  {
    storyId,
    code,
    fresh,
    at,
    first: kept,
    storyCode: { said, update, reset },
    story,
    fetched,
    onWrite,
  }: {
    storyId: StoryId;
    code: string;
    fresh: string[];
    at: number | undefined;
    first: string[] | undefined;
    storyCode: ReturnType<typeof useStoryCode>;
    story: ControlledStory;
    fetched: { name: string; argTypes: ArgTypes } | undefined;
    onWrite: (code: string, at: number, first: string[]) => void;
  }
): (ElementControls & { other?: string }) | { off: boolean } {
  const element = controlledElement(language, {
    code,
    at,
    component: story.component?.name,
    takesArgs: Boolean(story.parameters?.__isArgsStory),
  });
  if (typeof element !== 'object') {
    // Typed code that does not draw the story leaves it drawn with its args.
    return { off: element === undefined && said?.code !== undefined && !said.error };
  }
  const own =
    story.component !== undefined &&
    language.component(element.name, [story.component.name]) !== undefined;
  // A control that writes another prop does not move its row from under the hand that sets it.
  const first = kept ?? Object.keys(element.props);
  return {
    name: element.name,
    // Asked for once someone put the caret in such an element, or set one of its controls.
    other: own || at === undefined ? undefined : element.name,
    ...elementRows({
      element,
      argTypes: own
        ? story.component?.argTypes
        : fetched?.name === element.name
          ? fetched.argTypes
          : undefined,
      first,
      storyId,
      // The story's `include` and `exclude` name props of its own component.
      parameters: own
        ? story.parameters
        : {
            ...story.parameters,
            controls: { ...story.parameters?.controls, include: undefined, exclude: undefined },
          },
      inferRows: story.inferRows,
      content: language.content,
      gives: language.gives,
    }),
    updateArgs: (args) => {
      const written = Object.entries(args).reduce(
        (text, [prop, value]) => language.withProp(text, element.at, prop, value) ?? text,
        code
      );
      if (written === code) {
        return;
      }
      onWrite(written, element.at, first);
      // Code that says what the story's file says is no edit.
      if (fresh.includes(written)) {
        reset();
      } else {
        update(written);
      }
    },
  };
}

import {
  type Completion,
  type CompletionContext,
  type CompletionResult,
  autocompletion,
  snippetCompletion,
} from '@codemirror/autocomplete';
import { EditorView } from '@codemirror/view';

import type { StrictArgTypes, StrictInputType } from 'storybook/internal/types';

import { type CodeElement, type CodeLanguage, codeLanguage } from '../../../code-element/index.ts';
import { typography } from 'storybook/theming/emotion';

import { lightDark } from './code-colours.ts';
import { isEvent } from './element-controls.ts';

/** What the code of a story can name, for its editor to offer while it is typed in. */
export interface CodeComponents {
  /** What a tag of the code can open with, given the names its tags already open with. */
  names: (rendered: string[]) => Promise<string[]>;
  /** The props of the component an element draws, or `undefined` where it draws none known. */
  props: (element: CodeElement) => Promise<StrictArgTypes | undefined>;
}

// The few texts a prop can be, where its options or its type list them. A type that can also be
// nothing lists `null` among them.
function textsOf({ options, type }: StrictInputType): string[] | undefined {
  const listed = (options ?? (type?.name === 'enum' ? type.value : [])).filter(
    (value) => value != null
  );
  return listed.length > 0 && listed.every((value) => typeof value === 'string')
    ? listed
    : undefined;
}

// A prop is put in as it is most often written, with the caret where its value goes: `disabled`,
// `label=""`, `onClick={}`, and an event as the dialect listens to one; a flag as code where a bare
// attribute is no `true`, as in Angular. One that lists its values is an `enum`, and those are
// offered at once.
function propCompletion(language: CodeLanguage, name: string, argType: StrictInputType) {
  const texts = textsOf(argType);
  const kind = argType.type?.name;
  const event = isEvent(argType);
  const holds = event ? 'event' : texts || kind === 'string' ? 'text' : 'code';
  return snippetCompletion(
    kind === 'boolean' && !event && language.flags
      ? name
      : language.openProp(name, holds).join('${}'),
    {
      label: name,
      type: texts ? 'enum' : 'property',
      detail: argType.table?.type?.summary,
      info: argType.description || undefined,
      boost: argType.type?.required ? 1 : 0,
    }
  );
}

// What no attribute of a tag gives: a member the component exposes, and a slot in a language that
// fills its slots between the tags, as it does its content.
const notAnAttribute = (language: CodeLanguage, { table }: StrictInputType) =>
  table?.category === 'exposed' || (table?.category === 'slots' && language.content !== 'children');

const named = (labels: string[], type: string): Completion[] =>
  labels.map((label) => ({ label, type }));

// What can be typed where the caret is: a component after `<`, a prop the tag does not write yet
// inside a tag, and a value between the quotes of a prop that lists its values.
export const completions =
  (language: CodeLanguage, components: () => CodeComponents | undefined) =>
  async ({ state, pos, explicit }: CompletionContext): Promise<CompletionResult | null> => {
    const known = components();
    const place = known && language.placeAt(state.doc.toString(), pos);
    if (!place) {
      return null;
    }
    const { from } = place;
    if (place.writes === 'tag') {
      const rendered = language.tagNames(state.doc.toString());
      return { from, options: named(await known.names(rendered), 'class'), validFor: /^[\w.-]*$/ };
    }
    const { element, prop } = place;
    const argTypes = async () => (await known.props(element)) ?? {};
    if (place.writes === 'text') {
      const props = await argTypes();
      const texts = Object.hasOwn(props, prop) ? textsOf(props[prop]) : undefined;
      return texts ? { from, options: named(texts, 'constant'), validFor: /^[^'"]*$/ } : null;
    }
    // In the room between two props, something is offered once it is asked for or room is made.
    if (from === pos && !explicit && !/\s/.test(state.sliceDoc(pos - 1, pos))) {
      return null;
    }
    return {
      from,
      options: Object.entries(await argTypes())
        .filter(
          ([name, argType]) => !notAnAttribute(language, argType) && language.gives(name, argType)
        )
        .filter(([name]) => name === prop || !Object.hasOwn(element.props, name))
        .map(([name, argType]) => propCompletion(language, name, argType)),
      validFor: /^[\w-]*$/,
    };
  };

// The list floats over the page as a popover of the manager does, in the type of the code. The
// box that describes a prop stands beside the list, so the list itself is what is cut round.
const look = EditorView.theme({
  '.cm-tooltip': {
    border: `1px solid ${lightDark(['hsl(212 50% 30% / 0.15)', 'hsl(0 0% 100% / 0.1)'])}`,
    borderRadius: '6px',
    color: lightDark(['#2e3338', '#c9cccf']),
    backgroundColor: lightDark(['#ffffff', '#1b1c1d']),
    boxShadow: '0 4px 12px rgb(0 0 0 / 0.12)',
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': {
    borderRadius: '5px',
    fontFamily: 'inherit',
    fontSize: '12px',
    maxHeight: '14em',
  },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { padding: '3px 8px', lineHeight: '20px' },
  '.cm-tooltip-autocomplete ul li[aria-selected]': {
    color: 'inherit',
    backgroundColor: lightDark(['#dbecff', '#233952']),
  },
  '.cm-completionDetail': { color: lightDark(['#5c6570', '#95999d']), fontStyle: 'normal' },
  '.cm-tooltip.cm-completionInfo': {
    padding: '6px 10px',
    maxWidth: '320px',
    fontFamily: typography.fonts.base,
    fontSize: '12px',
  },
});

// Offers `components` while code in the renderer's language is typed, and with Ctrl+Space. Nothing
// for a renderer that registered no dialect of its language.
export async function completion(components: () => CodeComponents | undefined) {
  const language = await codeLanguage();
  return (
    language && [
      autocompletion({
        override: [completions(language, components)],
        activateOnCompletion: ({ type }) => type === 'enum',
        icons: false,
      }),
      look,
    ]
  );
}

// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

import { type Completion, CompletionContext } from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import type { StrictArgTypes } from 'storybook/internal/types';

import { codeLanguage } from '../../../code-element/index.ts';
import { completions } from './code-completion.ts';

// As Vue's: code a prop holds is bound with `:`, an event is listened to with `@`, and
// `<my-button>` names `MyButton` too.
const language = await codeLanguage({
  grammar: 'html',
  components: true,
  attribute: (name) =>
    name.startsWith('@')
      ? { prop: name.slice(1), holds: 'code' }
      : { prop: name.replace(/^:/, '') },
  printAttribute: (prop, value) => `${prop}="${String(value)}"`,
  printChildren: (value) => String(value),
  openAttribute: (prop, holds) => [`${holds === 'event' ? '@' : ':'}${prop}="`, '"'],
  content: 'default',
  names: (tag) => [tag, tag.replace(/(?:^|-)(\w)/g, (_, letter: string) => letter.toUpperCase())],
});

const props: StrictArgTypes = {
  label: { name: 'label', type: { name: 'string' } },
  items: { name: 'items', type: { name: 'array', value: { name: 'string' } } },
  disabled: { name: 'disabled', type: { name: 'boolean' } },
  press: { name: 'press', type: { name: 'function' }, table: { category: 'events' } },
  default: {
    name: 'default',
    type: { name: 'other', value: 'Slot' },
    table: { category: 'slots' },
  },
};
const source = completions(language, () => ({
  names: async () => ['MyButton'],
  // The component an element draws is found where the props are kept; see `useStoryCode`.
  props: async (element) => (language.component(element, ['MyButton']) ? props : undefined),
}));

// `|` marks the caret.
const complete = async (code: string) => {
  const at = code.indexOf('|');
  const state = EditorState.create({ doc: code.replace('|', '') });
  const result = await source(new CompletionContext(state, at, true));
  // What picking an option writes, in place of what is typed of it.
  const written = (option: Completion) => {
    const view = new EditorView({ state });
    if (typeof option.apply === 'function') {
      option.apply(view, option, result!.from, at);
    }
    return view.state.doc.toString();
  };
  return { result, written };
};

describe('completions in a template', () => {
  it('offers the props of the component a tag names another way, without its slots', async () => {
    const { result } = await complete('<my-button |');

    expect(result?.options.map(({ label }) => label)).toEqual([
      'label',
      'items',
      'disabled',
      'press',
    ]);
  });

  it('gives the names the tags of the code open with, for what is offered after `<`', async () => {
    const names = vi.fn(async (rendered: string[]) => rendered);
    const code = '<my-card><arrow-icon /><';
    const result = await completions(language, () => ({ names, props: async () => undefined }))(
      new CompletionContext(EditorState.create({ doc: code }), code.length, true)
    );

    expect(names).toHaveBeenCalledWith(['my-card', 'arrow-icon']);
    expect(result?.options.map(({ label }) => label)).toEqual(['my-card', 'arrow-icon']);
  });

  it('asks for the props of the element at the caret, and not for the names', async () => {
    const names = vi.fn(async () => ['MyButton']);
    const props = vi.fn(async () => ({}));
    const code = '<my-button size="lg" ';
    await completions(language, () => ({ names, props }))(
      new CompletionContext(EditorState.create({ doc: code }), code.length, true)
    );

    expect(names).not.toHaveBeenCalled();
    expect(props).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: 'my-button', props: { size: { value: 'lg' } } })
    );
  });

  it('writes a prop as the dialect writes text, code, a flag and an event', async () => {
    const { result, written } = await complete('<my-button |');
    const by = (label: string) => result!.options.find((option) => option.label === label)!;

    expect(written(by('label'))).toBe('<my-button label=""');
    expect(written(by('items'))).toBe('<my-button :items=""');
    expect(written(by('disabled'))).toBe('<my-button disabled');
    expect(written(by('press'))).toBe('<my-button @press=""');
  });

  it('leaves out an event the tag listens to already', async () => {
    const { result } = await complete('<my-button @press="go" |');

    expect(result?.options.map(({ label }) => label)).toEqual(['label', 'items', 'disabled']);
  });

  it('offers a slot as an attribute where the content is no slot, and never an exposed member', async () => {
    const jsx = await codeLanguage({
      grammar: 'jsx',
      attribute: (name) => ({ prop: name }),
      printAttribute: (prop, value) => `${prop}={${JSON.stringify(value)}}`,
      printChildren: (value) => String(value),
    });
    const exposed = {
      name: 'focus',
      type: { name: 'function' as const },
      table: { category: 'exposed' },
    };
    const offered = await completions(jsx, () => ({
      names: async () => ['Card'],
      props: async () => ({ default: props.default, focus: exposed }),
    }))(new CompletionContext(EditorState.create({ doc: '<Card ' }), 6, true));

    expect(offered?.options.map(({ label }) => label)).toEqual(['default']);
  });
});

describe('completions in a template of selectors and outputs', () => {
  it('opens a flag as code where a bare attribute is no true, and an output as an event', async () => {
    // As Angular's: a bare attribute gives the empty string, and an output has an `action`.
    const angular = await codeLanguage({
      grammar: 'html',
      components: true,
      attribute: (name) => ({ prop: name, alone: "''" }),
      printAttribute: (prop, value) => `${prop}="${String(value)}"`,
      printChildren: (value) => String(value),
      openAttribute: (prop, holds) =>
        holds === 'event' ? [`(${prop})="`, '"'] : [`[${prop}]="`, '"'],
    });
    const outputs = {
      primary: { name: 'primary', type: { name: 'boolean' as const } },
      clicked: {
        name: 'clicked',
        type: { name: 'other' as const, value: 'EventEmitter' },
        action: 'clicked',
      },
    };
    const doc = '<sb-button ';
    const state = EditorState.create({ doc });
    const result = await completions(angular, () => ({
      names: async () => ['sb-button'],
      props: async () => outputs,
    }))(new CompletionContext(state, doc.length, true));
    const written = (label: string) => {
      const option = result!.options.find((it) => it.label === label)!;
      const view = new EditorView({ state });
      if (typeof option.apply === 'function') {
        option.apply(view, option, result!.from, doc.length);
      }
      return view.state.doc.toString();
    };

    expect(written('primary')).toBe('<sb-button [primary]=""');
    expect(written('clicked')).toBe('<sb-button (clicked)=""');
  });
});

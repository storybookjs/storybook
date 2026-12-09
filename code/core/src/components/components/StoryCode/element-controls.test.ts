import { describe, expect, it, vi } from 'vitest';

import type { ArgTypes } from 'storybook/internal/types';

import { codeLanguage } from '../../../code-element/index.ts';
import { mergeServiceArgTypes as inferRows } from '../../../docs-tools/argTypes/docgenServiceArgTypes.ts';
import { controlledElement, elementControls, elementRows } from './element-controls.ts';

const jsx = await codeLanguage({
  grammar: 'jsx',
  attribute: (name) => ({ prop: name }),
  printAttribute: (prop, value) => `${prop}={${JSON.stringify(value)}}`,
  printChildren: (value) => String(value),
});

// As Vue's: the content of a tag is its default slot, and `<my-card>` names `MyCard` too.
const slotted = await codeLanguage({
  grammar: 'html',
  components: true,
  attribute: (name) => ({ prop: name }),
  printAttribute: (prop, value) => `${prop}="${String(value)}"`,
  printChildren: (value) => String(value),
  content: 'default',
  names: (tag) => [tag, tag.replace(/(?:^|-)(\w)/g, (_, letter: string) => letter.toUpperCase())],
});

const code = `<Card title="One">
  <Button size="sm" onClick={fn()}>Go</Button>
</Card>`;

describe('controlledElement', () => {
  it('is the first element that is the story component while no caret is in the code', () => {
    expect(controlledElement(jsx, { code, component: 'Button', takesArgs: false })).toMatchObject({
      name: 'Button',
    });
  });

  it('is the first element where the code does not name the story component', () => {
    expect(controlledElement(jsx, { code, component: 'Menu', takesArgs: false })).toMatchObject({
      name: 'Card',
    });
  });

  it('is the element the caret is in', () => {
    expect(
      controlledElement(jsx, { code, at: 3, component: 'Button', takesArgs: false })
    ).toMatchObject({ name: 'Card' });
  });

  it('is the story component again with the caret in no element', () => {
    const body = `() => {\n  const on = true;\n  return <Button />;\n}`;
    expect(
      controlledElement(jsx, { code: body, at: 12, component: 'Button', takesArgs: false })
    ).toMatchObject({ name: 'Button' });
  });

  it('is the args for a function that takes them', () => {
    const render = '(args) => <Button {...args} />';
    expect(controlledElement(jsx, { code: render, component: 'Button', takesArgs: true })).toBe(
      'args'
    );
  });

  it('is an element of a function with parameters in a story that takes no args', () => {
    const render = '(args) => <Button {...args} />';
    expect(
      controlledElement(jsx, { code: render, component: 'Button', takesArgs: false })
    ).toMatchObject({ name: 'Button' });
  });

  it('is nothing for code without an element', () => {
    expect(controlledElement(jsx, { code: `'text'`, takesArgs: true })).toBeUndefined();
  });
});

describe('controlledElement of markup', () => {
  const markup = codeLanguage({
    grammar: 'html',
    components: true,
    attribute: (name) => ({ prop: name }),
    printAttribute: (prop, value) => `${prop}="${value}"`,
    printChildren: String,
  });

  it('is the args where a render of the story draws the markup with them', async () => {
    const html = await markup;
    const template = '<Button [label]="label"></Button>';
    expect(controlledElement(html, { code: template, takesArgs: true, drawnWithArgs: true })).toBe(
      'args'
    );
    expect(controlledElement(html, { code: template, takesArgs: true })).toMatchObject({
      name: 'Button',
    });
  });
});

describe('elementRows', () => {
  const button = controlledElement(jsx, { code, component: 'Button', takesArgs: false });
  if (typeof button !== 'object') {
    throw new Error('The code has a Button');
  }
  const argTypes = {
    variant: { name: 'variant', type: { name: 'enum' as const, value: ['solid', 'ghost'] } },
    size: { name: 'size', type: { name: 'enum' as const, value: ['sm', 'lg'] } },
    children: { name: 'children', type: { name: 'other' as const, value: 'ReactNode' } },
    onClick: { name: 'onClick', type: { name: 'function' as const } },
  };
  const read = (first = Object.keys(button.props)) =>
    elementRows({
      element: button,
      argTypes,
      first,
      storyId: 'card--default',
      parameters: {},
      inferRows,
      content: 'children',
    });

  it('puts what the tag writes first, in the order it writes it', () => {
    expect(Object.keys(read().rows)).toEqual(['size', 'onClick', 'children', 'variant']);
  });

  it('keeps the order it is given while a control writes another prop', () => {
    expect(Object.keys(read(['children']).rows)).toEqual([
      'children',
      'size',
      'onClick',
      'variant',
    ]);
  });

  it('has no control for an event, also one its component says takes an object', () => {
    const { rows } = elementRows({
      element: button,
      argTypes: { pressed: { name: 'pressed', action: 'pressed', control: { type: 'object' } } },
      first: [],
      storyId: 'card--default',
      parameters: {},
      inferRows,
      content: 'children',
    });
    expect(rows.pressed.control).toEqual({ disable: true });
  });

  it('gives each row the value the tag writes out', () => {
    expect(read().args).toEqual({ size: 'sm', children: 'Go' });
  });

  it('edits a prop as its component says, and text between the tags as text', () => {
    const { rows } = read();
    expect(rows.size).toMatchObject({ control: { type: 'radio' }, options: ['sm', 'lg'] });
    expect(rows.variant).toMatchObject({ control: { type: 'radio' } });
    expect(rows.children).toMatchObject({ control: { type: 'text' } });
  });

  it('gives a value that is code no control', () => {
    expect(read().rows.onClick.control).toEqual({ disable: true });
  });

  it('has a row for a prop the component does not say, edited as what the tag writes', () => {
    const card = controlledElement(jsx, { code, at: 3, takesArgs: false });
    if (typeof card !== 'object') {
      throw new Error('The code has a Card');
    }
    const { rows } = elementRows({
      element: card,
      argTypes: undefined,
      first: ['title'],
      storyId: 'card--default',
      parameters: undefined,
      inferRows,
      content: 'children',
    });
    expect(rows.title).toMatchObject({ name: 'title', control: { type: 'text' } });
  });

  it('keeps a choice for a prop with options, whatever the tag writes', () => {
    const accordion = controlledElement(jsx, {
      code: '<Accordion type="single" />',
      component: 'Accordion',
      takesArgs: false,
    });
    if (typeof accordion !== 'object') {
      throw new Error('The code has an Accordion');
    }
    const { rows } = elementRows({
      element: accordion,
      // As a docgen without a type the controls know gives it: its options only.
      argTypes: { type: { name: 'type', options: ['single', 'multiple'] } },
      first: ['type'],
      storyId: 'accordion--default',
      parameters: undefined,
      inferRows,
      content: 'children',
    });
    expect(rows.type).toMatchObject({
      control: { type: 'radio' },
      options: ['single', 'multiple'],
    });
  });

  it('gives elements between the tags no control', () => {
    const card = controlledElement(jsx, { code, at: 3, takesArgs: false });
    if (typeof card !== 'object') {
      throw new Error('The code has a Card');
    }
    const { rows } = elementRows({
      element: card,
      argTypes: undefined,
      first: [],
      storyId: 'card--default',
      parameters: undefined,
      inferRows,
      content: 'children',
    });
    expect(rows.children.control).toEqual({ disable: true });
  });

  it('gives no control to a prop the tag does not give, as the language says', () => {
    const { rows } = elementRows({
      element: button,
      argTypes,
      first: [],
      storyId: 'card--default',
      parameters: {},
      inferRows,
      content: 'children',
      // As Web Components gives no slot, but what stands between its tags.
      gives: (prop) => prop !== 'variant' && prop !== 'children',
    });
    expect(rows.variant.control).toEqual({ disable: true });
    expect(rows.size).toMatchObject({ control: { type: 'radio' } });
    expect(rows.children).toMatchObject({ control: { type: 'text' } });
  });

  it('gives no control to a prop of its component that it cannot write', () => {
    const card = controlledElement(jsx, { code, at: 3, takesArgs: false });
    if (typeof card !== 'object') {
      throw new Error('The code has a Card');
    }
    const { rows } = elementRows({
      element: { ...card, props: { ...card.props, icon: { code: '<Star />' } } },
      argTypes: {
        title: { name: 'title', type: { name: 'string' } },
        icon: { name: 'icon', type: { name: 'other', value: 'ReactNode' } },
        footer: { name: 'footer', type: { name: 'string' } },
      },
      first: [],
      storyId: 'card--default',
      parameters: {},
      inferRows,
      content: 'children',
      gives: (prop) => prop !== 'footer',
    });
    // One the tag writes as code, and one no tag gives.
    expect(rows.icon.control).toEqual({ disable: true });
    expect(rows.footer.control).toEqual({ disable: true });
    // Elements between the tags, where the component documents no `children`.
    expect(rows.children.control).toEqual({ disable: true });
  });

  it('reads the text of an attribute as the number its prop takes', () => {
    const { args } = elementRows({
      element: {
        name: 'my-counter',
        at: 0,
        props: { count: { value: '3' }, label: { value: '3' } },
      },
      argTypes: { count: { name: 'count', type: { name: 'number' } } },
      first: [],
      storyId: 'counter--default',
      parameters: {},
      inferRows,
      content: 'children',
      textNumbers: true,
    });
    expect(args).toEqual({ count: 3, label: '3' });
    expect(
      elementRows({
        element: { name: 'my-counter', at: 0, props: { count: { value: '3' } } },
        argTypes: { count: { name: 'count', type: { name: 'number' } } },
        first: [],
        storyId: 'counter--default',
        parameters: {},
        inferRows,
        content: 'children',
      }).args.count
    ).toBe('3');
  });

  it('gives a control to a story that takes no args', () => {
    expect(
      elementRows({
        element: button,
        argTypes,
        first: [],
        storyId: 'card--default',
        parameters: { __isArgsStory: false },
        inferRows,
        content: 'children',
      }).rows.variant
    ).toMatchObject({ control: { type: 'radio' } });
  });
});

describe('the rows of an element whose content is a slot', () => {
  const card = controlledElement(slotted, {
    code: '<my-card title="One">Hi</my-card>',
    takesArgs: false,
  });
  if (typeof card !== 'object') {
    throw new Error('The code has a card');
  }
  const slot = (name: string) => ({
    name,
    type: { name: 'other' as const, value: 'Slot' },
    table: { category: 'slots' },
  });
  const { rows, args } = elementRows({
    element: card,
    argTypes: { default: slot('default'), header: slot('header') },
    first: ['title'],
    storyId: 'card--default',
    parameters: {},
    inferRows,
    content: slotted.content,
  });

  it('edits what stands between the tags as text, under the name of its slot', () => {
    expect(args).toEqual({ title: 'One', default: 'Hi' });
    expect(rows.default).toMatchObject({ control: { type: 'text' } });
    expect(rows).not.toHaveProperty('children');
  });

  it('gives another slot no control: it is filled between the tags', () => {
    expect(rows.header.control).toEqual({ disable: true });
  });
});

describe('elementControls', () => {
  const fresh = '<Button size={"sm"}>Go</Button>';
  const read = (input: {
    code?: string;
    typed?: string;
    error?: { message: string };
    at?: number;
    first?: string[];
    takesArgs?: boolean;
    argTypes?: Record<string, { name: string }>;
    language?: typeof jsx;
    names?: string[];
    fetched?: { name: string; argTypes: ArgTypes };
    fresh?: string;
  }) => {
    const update = vi.fn();
    const reset = vi.fn();
    const onWrite = vi.fn();
    const controls = elementControls(input.language ?? jsx, {
      storyId: 'button--default',
      code: input.code ?? input.typed ?? fresh,
      fresh: [input.fresh ?? fresh],
      at: input.at,
      first: input.first,
      storyCode: {
        said: { storyId: 'button--default', code: input.typed, error: input.error },
        edited: input.typed !== undefined,
        components: undefined,
        update,
        reset,
        resetWith: () => () => {},
      },
      story: {
        component: { name: 'Button', argTypes: input.argTypes ?? {} },
        parameters: { __isArgsStory: input.takesArgs ?? false },
        inferRows,
      },
      names: input.names,
      fetched: input.fetched,
      onWrite,
    });
    return { controls, update, reset, onWrite };
  };
  const element = (controls: ReturnType<typeof read>['controls']) => {
    if (!('name' in controls)) {
      throw new Error('The controls are of an element');
    }
    return controls;
  };

  it('writes what a control is set to into the code, as an edit', () => {
    const { controls, update, reset } = read({});
    element(controls).updateArgs({ size: 'lg' });
    expect(update).toHaveBeenCalledWith('<Button size={"lg"}>Go</Button>');
    expect(reset).not.toHaveBeenCalled();
  });

  it('writes every prop of one change into the code at once', () => {
    const { controls, update } = read({});
    element(controls).updateArgs({ size: undefined, children: 'Stop' });
    expect(update).toHaveBeenCalledExactlyOnceWith('<Button>Stop</Button>');
  });

  it('writes nothing for a value the tag has already', () => {
    const { controls, update, reset, onWrite } = read({});
    element(controls).updateArgs({ size: 'sm' });
    expect(update).not.toHaveBeenCalled();
    expect(reset).not.toHaveBeenCalled();
    expect(onWrite).not.toHaveBeenCalled();
  });

  it('resets the code when a control writes it back to what nobody typed', () => {
    const typed = '<Button size={"sm"}>Stop</Button>';
    const { controls, update, reset } = read({ typed });
    element(controls).updateArgs({ children: 'Go' });
    expect(reset).toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('says what it wrote, where its element starts, and the order its rows had', () => {
    const { controls, onWrite } = read({});
    element(controls).updateArgs({ disabled: true });
    expect(onWrite).toHaveBeenCalledWith('<Button size={"sm"} disabled={true}>Go</Button>', 0, [
      'size',
      'children',
    ]);
  });

  it('keeps the order of the rows a write had, while the caret stays where the write left it', () => {
    const written = '<Button size={"sm"} disabled={true}>Go</Button>';
    const { controls } = read({ typed: written, at: 0, first: ['size', 'children'] });
    expect(Object.keys(element(controls).rows)).toEqual(['size', 'children', 'disabled']);
  });

  it('asks for the props of another component the story files name, also before a caret', () => {
    const nested = '<Card><Button size={"sm"}>Go</Button></Card>';
    const names = ['Card', 'Button'];
    expect(read({ typed: nested, at: 1, names }).controls).toMatchObject({
      name: 'Card',
      other: 'Card',
    });
    // A story without args has the controls of its first element from the start, all of them.
    const withoutButton = '<Card>Go</Card>';
    expect(read({ typed: withoutButton, names }).controls).toMatchObject({
      name: 'Card',
      other: 'Card',
    });
    expect(read({ typed: nested, at: 1, names: ['Button'] }).controls).toMatchObject({
      other: undefined,
    });
  });

  it('names the element as its language does, by the component it draws', () => {
    const language = {
      ...jsx,
      head: (tag: { name: string }, name?: string) => `${tag.name}:${name}`,
    };
    const nested = '<Card><Button size={"sm"}>Go</Button></Card>';
    expect(element(read({ language }).controls).name).toBe('Button:Button');
    expect(element(read({ language, typed: nested, at: 1, names: ['Card'] }).controls).name).toBe(
      'Card:Card'
    );
    expect(element(read({ language, typed: nested, at: 1 }).controls).name).toBe('Card:undefined');
    expect(element(read({ typed: nested, at: 1, names: ['Card'] }).controls).name).toBe('Card');
  });

  it('has only the props of the component it names, where its tag draws another component too', async () => {
    // As Angular calls a directive by an attribute its selector names.
    const directives = await codeLanguage({
      grammar: 'html',
      components: true,
      attribute: (name) => ({ prop: name }),
      printAttribute: (prop, value) => `${prop}="${String(value)}"`,
      printChildren: String,
      draws: (tag, name) => Object.hasOwn(tag.props, name),
    });
    const code = '<button Button Tooltip="Hi" variant="outline" class="big">Go</button>';
    const rows = (names: string[]) =>
      Object.keys(
        element(
          read({
            language: directives,
            code,
            fresh: code,
            names,
            argTypes: { Button: { name: 'Button' }, size: { name: 'size' } },
          }).controls
        ).rows
      );

    expect(rows(['Button', 'Tooltip']).sort()).toEqual(['Button', 'children', 'size']);
    const shared = element(
      read({ language: directives, code, fresh: code, names: ['Button', 'Tooltip'] }).controls
    );
    expect(shared.args.children).toBe('Go');
    expect(shared.rows.children.control).not.toMatchObject({ disable: true });
    // A tag that draws one component has a row for each prop it writes, as a story has for an arg.
    expect(rows(['Button']).sort()).toEqual(
      ['Button', 'Tooltip', 'children', 'class', 'size', 'variant'].sort()
    );
    // Also the element of another component than the story's.
    const card = '<div Card class="big">Go</div>';
    const fetched = { name: 'Card', argTypes: { tone: { name: 'tone' } } };
    expect(
      Object.keys(
        element(
          read({ language: directives, code: card, fresh: card, names: ['Card'], fetched }).controls
        ).rows
      ).sort()
    ).toEqual(['Card', 'children', 'class', 'tone']);
  });

  it('has the props fetched for the name the element draws, and no others', () => {
    const nested = '<Card><Button size={"sm"}>Go</Button></Card>';
    const fetched = { name: 'Card', argTypes: { tone: { name: 'tone' } } };
    const rows = (input: Parameters<typeof read>[0]) =>
      Object.keys(element(read({ typed: nested, at: 1, ...input }).controls).rows);
    expect(rows({ names: ['Card'], fetched })).toContain('tone');
    expect(rows({ names: ['Card'], fetched: { ...fetched, name: 'Menu' } })).not.toContain('tone');
    expect(rows({ names: undefined, fetched })).not.toContain('tone');
  });

  it('keeps no arg control for an element of another component, which has no args', () => {
    const nested = '<Card><Button size={"sm"}>Go</Button></Card>';
    const fetched = { name: 'Card', argTypes: { tone: { name: 'tone' } } };
    const language = { ...jsx, gives: (prop: string) => prop !== 'tone' };
    const { controls } = read({
      code: nested,
      fresh: nested,
      at: 1,
      names: ['Card'],
      fetched,
      language,
      takesArgs: true,
    });
    expect(element(controls).rows.tone.control).toEqual({ disable: true });
  });

  it('leaves the args on for a function that takes them, also once it is typed', () => {
    const typed = '(args) => <Button {...args} />';
    expect(read({ typed, takesArgs: true }).controls).toEqual({ off: false });
  });

  it('says the args are off for typed code that takes none and has no element', () => {
    expect(read({ typed: `'text'` }).controls).toEqual({ off: true });
  });

  it('leaves the args on while typed code without an element does not draw the story', () => {
    expect(read({ typed: `'text`, error: { message: 'Unterminated string' } }).controls).toEqual({
      off: false,
    });
  });
});

describe('the controls of a template', () => {
  it("are of the story's component also where a tag names it another way", () => {
    const controls = elementControls(slotted, {
      storyId: 'card--default',
      code: '<my-card />',
      fresh: ['<my-card />'],
      at: 2,
      first: undefined,
      storyCode: {
        said: { storyId: 'card--default' },
        edited: false,
        components: undefined,
        update: vi.fn(),
        reset: vi.fn(),
        resetWith: () => () => {},
      },
      story: {
        component: {
          name: 'MyCard',
          argTypes: { size: { name: 'size', type: { name: 'string' } } },
        },
        parameters: {},
        inferRows,
      },
      names: undefined,
      fetched: undefined,
      onWrite: vi.fn(),
    });

    expect(controls).toMatchObject({ name: 'my-card', other: undefined });
    expect(controls).toHaveProperty('rows.size');
  });
});

describe('the controls of a template whose tags call a component by a selector', () => {
  it("are of the first element that draws the story's component, with its props", async () => {
    const selectors = await codeLanguage({
      grammar: 'html',
      components: true,
      attribute: (name) => ({ prop: name }),
      printAttribute: (prop, value) => `${prop}="${String(value)}"`,
      printChildren: String,
      draws: (element, name) => name === `${element.name}[${Object.keys(element.props)[0]}]`,
    });
    const code = '<div><button primary>Go</button></div>';
    const controls = elementControls(selectors, {
      storyId: 'button--default',
      code,
      fresh: [code],
      at: undefined,
      first: undefined,
      storyCode: {
        said: { storyId: 'button--default' },
        edited: false,
        components: undefined,
        update: vi.fn(),
        reset: vi.fn(),
        resetWith: () => () => {},
      },
      story: {
        component: { name: 'button[primary]', argTypes: { size: { name: 'size' } } },
        parameters: {},
        inferRows,
      },
      names: undefined,
      fetched: undefined,
      onWrite: vi.fn(),
    });

    expect(controls).toMatchObject({ name: 'button', own: true });
    expect(controls).toHaveProperty('rows.size');
  });
});

import { describe, expect, it, vi } from 'vitest';

import { codeLanguage } from '../../../code-element/index.ts';
import { mergeServiceArgTypes as inferRows } from '../../../docs-tools/argTypes/docgenServiceArgTypes.ts';
import {
  controlledElement,
  elementControls,
  elementRows,
  watchComponent,
} from './element-controls.ts';

const jsx = await codeLanguage({
  grammar: 'jsx',
  attribute: (name) => ({ prop: name }),
  printAttribute: (prop, value) => `${prop}={${JSON.stringify(value)}}`,
  printChildren: (value) => String(value),
});

const tag = (name: string) => ({ name, at: 0, props: {} });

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
    });
    expect(rows.title).toMatchObject({ name: 'title', control: { type: 'text' } });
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
    });
    expect(rows.children.control).toEqual({ disable: true });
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
      }).rows.variant
    ).toMatchObject({ control: { type: 'radio' } });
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
  }) => {
    const update = vi.fn();
    const reset = vi.fn();
    const onWrite = vi.fn();
    const controls = elementControls(jsx, {
      storyId: 'button--default',
      code: input.code ?? input.typed ?? fresh,
      fresh: [fresh],
      at: input.at,
      first: input.first,
      storyCode: {
        said: { storyId: 'button--default', code: input.typed, error: input.error },
        edited: input.typed !== undefined,
        components: undefined,
        update,
        reset,
        playing: false,
        resetWith: () => () => {},
      },
      story: {
        component: { name: 'Button', argTypes: {} },
        parameters: { __isArgsStory: input.takesArgs ?? false },
        inferRows,
      },
      fetched: undefined,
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

  it('asks for the props of another component only once a caret is in one', () => {
    const nested = '<Card><Button size={"sm"}>Go</Button></Card>';
    expect(read({ typed: nested, at: 1 }).controls).toMatchObject({
      name: 'Card',
      other: { name: 'Card', at: 0 },
    });
    const withoutButton = '<Card>Go</Card>';
    expect(read({ typed: withoutButton }).controls).toMatchObject({
      name: 'Card',
      other: undefined,
    });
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

describe('watchComponent', () => {
  type Listener = (state: { data?: unknown }) => void;
  const serviceOf = () => {
    const names = new Set<Listener>();
    const components = new Map<string, Listener>();
    const left: string[] = [];
    const service = {
      queries: {
        storyComponents: {
          subscribe: (_input: unknown, listener: Listener) => {
            names.add(listener);
            return () => left.push('names');
          },
        },
        storyComponent: {
          subscribe: ({ key }: { key: string }, listener: Listener) => {
            components.set(key, listener);
            return () => left.push(key);
          },
        },
      },
    };
    const say = (data: unknown) => names.forEach((listener) => listener({ data }));
    return { service: service as never, say, components, left };
  };

  it('hears the props of the component the name has, and of the one it has next', () => {
    const { service, say, components, left } = serviceOf();
    const onArgTypes = vi.fn();
    watchComponent(jsx, service, 'card', tag('Button'), onArgTypes);

    say({ id: 'card', components: { Button: 'one' } });
    components.get('one')!({ data: { argTypes: { size: { name: 'size' } } } });
    expect(onArgTypes).toHaveBeenLastCalledWith({ size: { name: 'size' } });

    say({ id: 'card', components: { Button: 'two' } });
    expect(left).toEqual(['one']);
    components.get('two')!({ data: { argTypes: { kind: { name: 'kind' } } } });
    expect(onArgTypes).toHaveBeenLastCalledWith({ kind: { name: 'kind' } });
  });

  it('keeps the props it heard when the component is gone under its key', () => {
    const { service, say, components } = serviceOf();
    const onArgTypes = vi.fn();
    watchComponent(jsx, service, 'card', tag('Button'), onArgTypes);
    say({ id: 'card', components: { Button: 'one' } });
    components.get('one')!({ data: { argTypes: {} } });

    components.get('one')!({ data: undefined });

    expect(onArgTypes).toHaveBeenCalledTimes(1);
  });

  it('asks for nothing while the story files do not name the component', () => {
    const { service, say, components } = serviceOf();
    watchComponent(jsx, service, 'card', tag('constructor'), vi.fn());
    say({ id: 'card', components: { Button: 'one' } });
    expect(components.size).toBe(0);
  });

  it('stops listening to the names and to the component', () => {
    const { service, say, left } = serviceOf();
    const leave = watchComponent(jsx, service, 'card', tag('Button'), vi.fn());
    say({ id: 'card', components: { Button: 'one' } });

    leave();

    expect(left).toEqual(['names', 'one']);
  });
});

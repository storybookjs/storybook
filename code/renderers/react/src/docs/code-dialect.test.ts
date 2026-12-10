import { describe, expect, it } from 'vitest';

import { codeLanguage } from 'storybook/internal/code-element';

import { codeDialect } from './code-dialect.ts';

const jsx = await codeLanguage(codeDialect);

// `|` marks the place in the code that is read or written.
const element = (code: string) => jsx.elementAt(code.replace('|', ''), code.indexOf('|'));
const set = (code: string, prop: string, value: unknown) =>
  jsx.withProp(code.replace('|', ''), code.indexOf('|'), prop, value);

const group = `<ToggleGroup aria-label="Align" defaultValue={['center']} onValueChange={fn()}>
  <>
    <ToggleGroupItem value="left" disabled>
      le|ft
    </ToggleGroupItem>
    <Icon />
  </>
</ToggleGroup>`;

describe('the element at a place', () => {
  it('is the innermost one the place is in, with what its tag writes as values', () => {
    expect(element(group)).toEqual({
      name: 'ToggleGroupItem',
      at: group.indexOf('<ToggleGroupItem'),
      props: {
        value: { value: 'left' },
        disabled: { value: true },
        children: { value: 'left' },
      },
    });
  });

  it('is the element around a fragment, which has no name', () => {
    expect(element(group.replace('|', '').replace('<>', '<>|'))).toEqual({
      name: 'ToggleGroup',
      at: 0,
      props: {
        'aria-label': { value: 'Align' },
        defaultValue: { value: ['center'] },
        onValueChange: { code: 'fn()' },
        children: { code: expect.stringContaining('<ToggleGroupItem') },
      },
    });
  });

  it('is the first element at the very start of the code', () => {
    expect(element('|<Button primary />')).toEqual({
      name: 'Button',
      at: 0,
      props: { primary: { value: true } },
    });
  });

  it('is the inner one of two elements the place is between', () => {
    expect(element('<A>|<B /></A>')?.name).toBe('B');
    expect(element('<A><B />|</A>')?.name).toBe('B');
    expect(element('<A><B /> | </A>')?.name).toBe('A');
  });

  it('is an element of a function as it is one of JSX', () => {
    const code =
      '() => {\n  const [value, setValue] = useState([1]);\n  return <Slider| aria-label="Opacity" value={value} onValueChange={setValue} />;\n}';
    expect(element(code)?.props).toEqual({
      'aria-label': { value: 'Opacity' },
      value: { code: 'value' },
      onValueChange: { code: 'setValue' },
    });
    expect(set(code, 'disabled', true)).toContain('onValueChange={setValue} disabled />');
  });

  it('is nothing where the code has no element', () => {
    expect(element('fn(|)')).toBeUndefined();
    expect(set('fn(|)', 'a', 1)).toBeUndefined();
  });

  it('has the name its tag is opened with', () => {
    expect(element('<Menu.Item| />')?.name).toBe('Menu.Item');
    expect(element('<div| />')?.name).toBe('div');
  });
});

describe('what a tag gives', () => {
  it('is the value between braces where the code writes one out, and the code where it does not', () => {
    const code = `<A| a={3} b={-1.5} c={false} d={null} e={{ k: 1, 'q': [true] }} f={() => 1} g={<B />} h={x} i={{ ...x }} {...rest} />`;
    expect(element(code)?.props).toEqual({
      a: { value: 3 },
      b: { value: -1.5 },
      c: { value: false },
      d: { value: null },
      e: { value: { k: 1, q: [true] } },
      f: { code: '() => 1' },
      g: { code: '<B />' },
      h: { code: 'x' },
      i: { code: '{ ...x }' },
    });
  });

  it('is its code for an element, and nothing for a spread', () => {
    expect(element('<A| icon=<B /> {...rest} />')?.props).toEqual({ icon: { code: '<B />' } });
  });

  it('is the string a quoted attribute holds, with its character references read', () => {
    expect(element(`<A| a="x &amp; y" b='say "hi"' c={'it\\'s'} d="&eacute;" />`)?.props).toEqual({
      a: { value: 'x & y' },
      b: { value: 'say "hi"' },
      c: { code: `'it\\'s'` },
      d: { code: '&eacute;' },
    });
  });

  it('is the text between its tags as children, and one expression there as its value', () => {
    expect(element('<A|>\n  Hello\n  world\n</A>')?.props.children).toEqual({
      value: 'Hello world',
    });
    expect(element(`<A|>{'a < b'}</A>`)?.props.children).toEqual({ value: 'a < b' });
    expect(element('<A|>{label}</A>')?.props.children).toEqual({ code: 'label' });
    expect(element('<A|>Hello {name}</A>')?.props.children).toEqual({ code: 'Hello {name}' });
    expect(element('<A|></A>')?.props).toEqual({});
  });
});

describe('the first element', () => {
  const code = '<div><Label>Name</Label><Input size="sm" /><Input /></div>';

  it('is the first one of the name', () => {
    expect(jsx.firstElement(code, 'Input')).toEqual({
      name: 'Input',
      at: code.indexOf('<Input'),
      props: { size: { value: 'sm' } },
    });
    expect(jsx.firstElement(code, 'Button')).toBeUndefined();
  });

  it('is the first one of all without a name', () => {
    expect(jsx.firstElement(code)?.name).toBe('div');
    expect(jsx.firstElement('args.label')).toBeUndefined();
  });
});

describe('the code with a prop written', () => {
  it('writes a prop as JSX most often does', () => {
    expect(set('<A| />', 'size', 'sm')).toBe('<A size="sm" />');
    expect(set('<A| />', 'disabled', true)).toBe('<A disabled />');
    expect(set('<A| />', 'disabled', false)).toBe('<A disabled={false} />');
    expect(set('<A| />', 'count', 3)).toBe('<A count={3} />');
    expect(set('<A| />', 'label', 'say "hi"')).toBe(`<A label={"say \\"hi\\""} />`);
    expect(set('<A| />', 'value', ['a', { b: 1 }])).toBe(`<A value={["a", { b: 1 }]} />`);
    expect(set('<A|>x</A>', 'size', 'sm')).toBe('<A size="sm">x</A>');
  });

  it('writes a prop the tag has in its place, and takes it out with the room before it', () => {
    expect(set('<A| size="sm" wide />', 'size', 'lg')).toBe('<A size="lg" wide />');
    expect(set('<A| size="sm" wide />', 'size', undefined)).toBe('<A wide />');
    expect(set('<A| size="sm" wide />', 'wide', undefined)).toBe('<A size="sm" />');
    expect(set('<A| />', 'size', undefined)).toBeUndefined();
  });

  it('gives a new prop a line of its own in a tag with a prop a line', () => {
    expect(set('<A|\n  size="sm"\n  wide\n/>', 'count', 3)).toBe(
      '<A\n  size="sm"\n  wide\n  count={3}\n/>'
    );
  });

  it('writes text between the tags, and keeps the room around it', () => {
    expect(set(group, 'children', 'start')).toContain(
      'disabled>\n      start\n    </ToggleGroupItem>'
    );
    expect(set('<A|>x</A>', 'children', '')).toBe('<A></A>');
    expect(set('<A|></A>', 'children', 'x')).toBe('<A>x</A>');
    expect(set('<A|>x</A>', 'children', 'a < b')).toBe(`<A>{"a < b"}</A>`);
    expect(set(`<A|>{"a < b"}</A>`, 'children', 'b')).toBe('<A>b</A>');
  });

  it('gives a tag that closes itself a closing tag for its text', () => {
    expect(set('<A| size="sm" />', 'children', 'x')).toBe('<A size="sm">x</A>');
    expect(set('<A| />', 'children', '')).toBeUndefined();
  });

  it('leaves children that are more than a value as they are', () => {
    expect(set('<A|><B /></A>', 'children', 'x')).toBeUndefined();
    expect(set('<A|>Hello {name}</A>', 'children', 'x')).toBeUndefined();
  });

  it('writes nothing for a value JSX has no code for', () => {
    expect(set('<A| />', 'onClick', () => {})).toBeUndefined();
  });

  it.each([
    'sm',
    'say "hi"',
    "it's a\nline & more",
    3,
    -1.5,
    true,
    false,
    null,
    ['a', { b: 1 }],
    { 'a-b': [true, null], c: 'd' },
  ])('reads %j back as it was written', (value) => {
    const code = set('<A| />', 'prop', value)!;
    expect(jsx.elementAt(code, 0)?.props.prop).toEqual({ value });
  });

  it.each(['Save', 'a < b', '{braces}', ' padded '])('reads the children %j back', (value) => {
    const code = set('<A|></A>', 'children', value)!;
    expect(jsx.elementAt(code, 0)?.props.children).toEqual({ value });
  });
});

describe('a prop that is still to get its value', () => {
  it('is opened with quotes for text and with braces for code', () => {
    expect(jsx.openProp('label', 'text')).toEqual(['label="', '"']);
    expect(jsx.openProp('onClick', 'code')).toEqual(['onClick={', '}']);
  });
});

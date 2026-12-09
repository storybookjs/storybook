import { describe, expect, it, vi } from 'vitest';

import { UnprintableArgError } from '../docs-tools/snippetTemplate.ts';
import { registerCodeDialect } from './dialect.ts';
import { type CodeDialect, codeLanguage } from './index.ts';

const dialect: Pick<CodeDialect, 'attribute' | 'printAttribute' | 'printChildren'> = {
  attribute: (name) => {
    if (name.startsWith('{')) {
      const variable = name.slice(1, -1);
      return variable.startsWith('...') ? undefined : { prop: variable, alone: variable };
    }
    if (name.startsWith(':')) {
      return { prop: name.slice(1), holds: 'expression' };
    }
    return name.startsWith('@') ? { prop: name, holds: 'code' } : { prop: name };
  },
  printAttribute: (prop, value) => {
    if (typeof value === 'function') {
      throw new UnprintableArgError(prop);
    }
    return value === false ? '' : value === true ? prop : `${prop}="${String(value)}"`;
  },
  printChildren: (value) => String(value),
};

const html = await codeLanguage({ grammar: 'html', ...dialect });
const template = await codeLanguage({
  grammar: 'html',
  components: true,
  code: ['{', '}'],
  ...dialect,
});
const jsx = await codeLanguage({ grammar: 'jsx', ...dialect });
const mustache = await codeLanguage({ grammar: 'html', code: ['{{', '}}'], ...dialect });
const pascal = (tag: string) =>
  tag.replace(/(?:^|-)(\w)/g, (_, letter: string) => letter.toUpperCase());
// As Vue's: the content of a tag is its default slot, and `<my-card>` names `MyCard` too.
const slotted = await codeLanguage({
  grammar: 'html',
  components: true,
  ...dialect,
  content: 'default',
  names: (tag) => [tag, pascal(tag)],
});

// `|` marks the place in the code that is read or written.
const tagged = (name: string) => ({ name, at: 0, props: {} });
const at = (code: string) => [code.replace('|', ''), code.indexOf('|')] as const;

describe('code that takes args', () => {
  it.each([
    'args => <A {...args} />',
    '(args) => <A {...args} />',
    '({ on, ...args }) => {\n  return <A {...args} />;\n}',
    'async (args: Props) => <A />',
    'function (args) { return <A />; }',
    'function Story(args) { return <A />; }',
  ])('%s is a function with a parameter', (code) => {
    expect(jsx.takesArgs(code)).toBe(true);
  });

  it.each([
    '<A onClick={(event) => {}} />',
    '() => <A />',
    '(/* none */) => <A />',
    'function () { return <A />; }',
    '',
  ])('%s takes nothing', (code) => {
    expect(jsx.takesArgs(code)).toBe(false);
  });

  it('is never markup', () => {
    expect(template.takesArgs('<A let:item>{item}</A>')).toBe(false);
  });
});

describe('a bare attribute', () => {
  it('gives true, or what its dialect says it stands for', async () => {
    expect([template.flags, template.elementAt('<A on />', 1)?.props.on]).toEqual([
      true,
      { value: true },
    ]);
    // As Angular's: a bare attribute gives its input the empty string.
    const empty = await codeLanguage({
      grammar: 'html',
      ...dialect,
      attribute: (name) => ({ prop: name, alone: "''" }),
    });
    expect([empty.flags, empty.elementAt('<A on />', 1)?.props.on]).toEqual([false, { value: '' }]);
  });
});

describe('an expression', () => {
  const read = (expression: string) => jsx.elementAt(`<A a={${expression}} />`, 1)?.props.a;

  it.each([
    ['3', 3],
    ['-1.5', -1.5],
    ['1_000', 1000],
    ['0x10', 16],
    ['(-3)', -3],
    ['true', true],
    ['null', null],
    [`'it\\'s'`, "it's"],
    [`"a\\n\\u00e9\\u{1F600}\\x41\\q"`, 'a\né😀Aq'],
    [`[1, 'a', [true]]`, [1, 'a', [true]]],
    [`{ a: 1, 'b-c': { d: null }, 2: [] }`, { a: 1, 'b-c': { d: null }, 2: [] }],
  ])('%s is read as the value it writes out', (expression, value) => {
    expect(read(expression)).toEqual({ value });
  });

  it('undefined is read as no value', () => {
    expect(read('undefined')).toStrictEqual({ value: undefined });
  });

  it.each([
    'x',
    'fn()',
    '() => 1',
    '1 + 1',
    '10n',
    '`a${b}`',
    '[1, , 2]',
    '{ ...x }',
    '{ a }',
    '{ [k]: 1 }',
    '{ __proto__: null }',
    '{ "__proto__": null }',
    '{ a() {} }',
    '1, 2',
    `'a' as const`,
    '3 /* three */',
    `"\\u{110000}"`,
  ])('%s is its code', (expression) => {
    expect(read(expression)).toEqual({ code: expression });
  });
});

describe('an element of markup', () => {
  it('is read with the attributes its tag has, and the text between its tags', () => {
    const [code, place] = at(
      '<my-button label="a &amp; b" disabled count=3>\n  Sa|ve\n</my-button>'
    );
    expect(html.elementAt(code, place)).toEqual({
      name: 'my-button',
      at: 0,
      props: {
        label: { value: 'a & b' },
        disabled: { value: true },
        count: { value: '3' },
        children: { value: 'Save' },
      },
    });
  });

  it('is its code where it has a character reference that is not read', () => {
    const [code, place] = at('<p| title="caf&eacute;">caf&eacute; &#233; &#x1F600;</p>');
    expect(html.elementAt(code, place)?.props).toEqual({
      title: { code: 'caf&eacute;' },
      children: { code: 'caf&eacute; &#233; &#x1F600;' },
    });
    expect(html.elementAt('<p>&#233; &#x1F600; &nbsp;</p>', 1)?.props.children).toEqual({
      value: 'é 😀  ',
    });
  });

  it('gives a prop what the attribute holds that counts for it', () => {
    const code = '<A size="sm" size="lg" />';
    expect(html.elementAt(code, 1)?.props).toEqual({ size: { value: 'sm' } });
    expect(html.withProp(code, 1, 'size', 'md')).toBe('<A size="md" size="lg" />');
    expect(jsx.elementAt(code, 1)?.props).toEqual({ size: { value: 'lg' } });
    expect(jsx.withProp(code, 1, 'size', 'md')).toBe('<A size="sm" size="md" />');
  });

  it('loses a prop that is taken out wherever its tag has it', () => {
    expect(jsx.withProp('<A size="sm" b size="lg" />', 1, 'size', undefined)).toBe('<A b />');
  });

  it('holds what follows it where `/>` does not close a tag', () => {
    expect(html.elementAt(...at('<my-a /><my-b>|</my-b>'))?.name).toBe('my-b');
    expect(html.elementAt('<my-a /><my-b></my-b>', 1)?.props).toEqual({});
    expect(html.withProp('<my-a /><my-b></my-b>', 1, 'children', 'x')).toBeUndefined();
  });

  it('ends where `/>` closes its tag', () => {
    const code = '<A /><B></B>';
    expect(template.firstElement(code, 'B')?.at).toBe(5);
    expect(template.withProp(code, 1, 'children', 'x')).toBe('<A>x</A><B></B>');
  });

  it('is a component where its name is capitalised, whatever html closes by itself', () => {
    const code = '<Link to="/"><Input size="sm">Name</Input><P><Li /></P></Link>';
    expect(template.elementAt(code, 1)?.props.children).toEqual({
      code: '<Input size="sm">Name</Input><P><Li /></P>',
    });
    expect(template.firstElement(code, 'Input')?.props).toEqual({
      size: { value: 'sm' },
      children: { value: 'Name' },
    });
    expect(template.firstElement(code, 'Li')?.at).toBe(code.indexOf('<Li /'));
    expect(template.firstElement('<input size="sm"><b>Name</b>')?.props).toEqual({
      size: { value: 'sm' },
    });
  });

  it('gets its children after the room it has between its tags', () => {
    expect(template.withProp('<A>\n</A>', 1, 'children', 'x')).toBe('<A>\nx</A>');
  });

  it('has no children to write where it has no closing tag', () => {
    expect(html.withProp('<input disabled>', 1, 'children', 'x')).toBeUndefined();
    expect(html.withProp('<p>one<p>two</p>', 1, 'children', 'x')).toBeUndefined();
    expect(html.withProp('<p>one<p>two</p>', 1, 'lang', 'en')).toBe('<p lang="en">one<p>two</p>');
  });

  it('leaves out an attribute its language has none for', () => {
    expect(html.withProp('<my-a disabled label="x">', 1, 'disabled', false)).toBe(
      '<my-a label="x">'
    );
  });
});

describe('the first element', () => {
  const code = '<div><my-label>Name</my-label><my-input size="sm"></my-input></div>';

  it('is the first one of the code', () => {
    expect(html.firstElement(code)?.name).toBe('div');
    expect(html.firstElement('no element')).toBeUndefined();
  });

  it('is the first one of a name, and none where no element has it', () => {
    expect(html.firstElement(code, 'my-input')).toEqual({
      name: 'my-input',
      at: code.indexOf('<my-input'),
      props: { size: { value: 'sm' } },
    });
    expect(html.firstElement(code, 'my-button')).toBeUndefined();
  });

  it('is the first one that draws a component, where the dialect says what does', async () => {
    // A component called by an attribute its element writes, as an Angular selector can be.
    const byAttribute = await codeLanguage({
      grammar: 'html',
      ...dialect,
      draws: (element, name) => Object.hasOwn(element.props, name),
    });
    expect(byAttribute.firstElement(code, 'size')?.name).toBe('my-input');
    expect(byAttribute.component(byAttribute.firstElement(code)!, ['size'])).toBeUndefined();
    expect(html.component(html.firstElement(code, 'my-label')!, ['my-label'])).toBe('my-label');
  });
});

describe('code that stays as it is', () => {
  it.each([
    ['a value its language has no code for', '<my-a>', 'onclick', () => {}],
    ['a prop that is not there to take out', '<my-a>', 'size', undefined],
    ['an attribute its language leaves out, and the tag has not', '<my-a>', 'disabled', false],
    ['a prop that is as asked already', '<my-a size="sm">', 'size', 'sm'],
    ['children that are as asked already', '<my-a>x</my-a>', 'children', 'x'],
    ['no children to take out', '<my-a></my-a>', 'children', undefined],
    ['a tag that is not closed yet', '<my-a label="x"', 'size', 'sm'],
    ['a name no tag can write', '<my-a>', 'x onclick="go()"', 'sm'],
    ['a name with a bracket in it', '<my-a>', 'a{b}', 'sm'],
  ])('for %s', (_, code, prop, value) => {
    expect(html.withProp(code, 1, prop, value)).toBeUndefined();
  });

  it('passes on what goes wrong in a printer', async () => {
    const broken = await codeLanguage({
      grammar: 'html',
      ...dialect,
      printAttribute: () => {
        throw new TypeError('broken');
      },
    });
    expect(() => broken.withProp('<my-a>', 1, 'size', 'sm')).toThrow('broken');
  });
});

describe('a comment in a tag', () => {
  it('stays a comment when a prop is written after it', () => {
    expect(jsx.withProp('<A\n  a="1" // one\n/>', 1, 'z', 2)).toBe(
      '<A\n  a="1"\n  z="2" // one\n/>'
    );
    expect(jsx.withProp('<A a="1" /* one */ />', 1, 'z', 2)).toBe('<A a="1" z="2" /* one */ />');
  });

  it('keeps the line it ends on when the prop after it is taken out', () => {
    expect(jsx.withProp('<A // one\n  b="2" />', 1, 'b', undefined)).toBe('<A // one\n   />');
  });
});

describe('code in markup', () => {
  it('is not read as markup, whatever it holds', () => {
    const code = `<A on={() => a > b} class="x {y ? "a" : '>'}" data={{ a: '}' }} {label} {...rest} @go={/* don't } */ go}>{#if a > b}<B />{/if}</A>`;
    expect(template.elementAt(code, 1)).toEqual({
      name: 'A',
      at: 0,
      props: {
        on: { code: '() => a > b' },
        class: { code: `x {y ? "a" : '>'}` },
        data: { value: { a: '}' } },
        label: { code: 'label' },
        '@go': { code: `/* don't } */ go` },
        children: { code: '{#if a > b}<B />{/if}' },
      },
    });
    expect(template.firstElement(code, 'B')?.at).toBe(code.indexOf('<B'));
  });

  it('is what an attribute holds that binds an expression', () => {
    expect(
      template.elementAt(`<A :a="3" :b="['say &quot;hi&quot;']" :c="go()" :d />`, 1)?.props
    ).toEqual({
      a: { value: 3 },
      b: { value: ['say "hi"'] },
      c: { code: 'go()' },
      d: { code: '' },
    });
  });

  it('is the value between the tags where it is all there is', () => {
    expect(template.elementAt('<A>\n  {"a < b"}\n</A>', 1)?.props.children).toEqual({
      value: 'a < b',
    });
    expect(template.elementAt('<A>{name}</A>', 1)?.props.children).toEqual({ code: 'name' });
    expect(template.elementAt('<A>Hello {name}</A>', 1)?.props.children).toEqual({
      code: 'Hello {name}',
    });
    expect(template.withProp('<A>{"a < b"}</A>', 1, 'children', 'c')).toBe('<A>c</A>');
  });

  it('runs to the end of the code while it is being typed, and nothing is written into it', () => {
    const code = '<A on={() => go(a > b) size="sm">Save</A>';
    expect(template.elementAt(code, 1)?.props).toEqual({
      on: { code: '() => go(a > b) size="sm">Save</A' },
    });
    expect(template.withProp(code, 1, 'children', 'Go')).toBeUndefined();
    expect(template.withProp(code, 1, 'size', 'lg')).toBeUndefined();
    expect(template.elementAt('<A>Hello {na</A>', 1)?.props).toEqual({});
  });

  it('is not looked for in a comment, a script or a style', () => {
    const code =
      '<!-- { -->\n<script>\n  // see {docs\n  const s = "a{";\n</script>\n<style>a {</style>\n<B on={() => a > b} />';
    expect(template.firstElement(code, 'B')).toEqual({
      name: 'B',
      at: code.indexOf('<B'),
      props: { on: { code: '() => a > b' } },
    });
  });

  it('is text in a language that has none', () => {
    expect(html.elementAt('<my-a>{name}</my-a>', 1)?.props.children).toEqual({ value: '{name}' });
  });

  it('is all of the text between two tags that has a block of its language', async () => {
    const { elementAt } = await codeLanguage({ grammar: 'html', blocks: /[@{}]/, ...dialect });
    expect(elementAt('<a>@if (on) { On }</a>', 1)?.props.children).toEqual({
      code: '@if (on) { On }',
    });
    expect(elementAt('<a>On</a>', 1)?.props.children).toEqual({ value: 'On' });
  });

  it('ends at the braces its language closes it with', () => {
    expect(mustache.elementAt('<a>{{ a < b }}</a>', 1)?.props).toEqual({
      children: { code: 'a < b' },
    });
  });

  it('is read in the time its length takes, however it is nested', () => {
    const started = performance.now();
    expect(template.elementAt(`<A>${'{"'.repeat(20_000)}</A>`, 1)?.name).toBe('A');
    expect(template.elementAt(`<A a={${'`${'.repeat(20_000)}} />`, 1)?.name).toBe('A');
    expect(template.elementAt(`<A>${'{a}'.repeat(20_000)}</A>`, 1)?.name).toBe('A');
    expect(mustache.elementAt(`<a>${'{'.repeat(20_000)}x${'}y'.repeat(20_000)}</a>`, 1)?.name).toBe(
      'a'
    );
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('the names the tags of the code open with', () => {
  it('are each name once, in the order the code writes them, without a fragment', () => {
    expect(
      jsx.tagNames('<Card><Button /><>x</><Menu.Item>a</Menu.Item><Button label="b" /></Card>')
    ).toEqual(['Card', 'Button', 'Menu.Item']);
    expect(template.tagNames('<my-card><button>a</button></my-card>')).toEqual([
      'my-card',
      'button',
    ]);
  });
});

describe('JavaScript that holds its markup in template literals', () => {
  it('reads the tags of its literals, and none of its comments or strings', async () => {
    const script = await codeLanguage({
      grammar: 'html',
      code: ['${', '}'],
      script: true,
      ...dialect,
    });
    const code = [
      '() => {',
      '  // return `<div>${label}</div>`;',
      "  const tag = '<span>';",
      '  return `<button title="${tag}">Go</button>`;',
      '}',
    ].join('\n');
    expect(script.tagNames(code)).toEqual(['button']);
    expect(script.firstElement(code)?.props).toEqual({
      title: { code: '${tag}' },
      children: { value: 'Go' },
    });
    // Markup is read as it is.
    expect(script.tagNames('<p>// <b>x</b></p>')).toEqual(['p', 'b']);
    // A comment being typed, and a regular expression that holds a quote, a backtick or `//`.
    expect(script.tagNames('() => /* ')).toEqual([]);
    expect(script.tagNames('a /* <i>x</i>')).toEqual([]);
    expect(
      script.tagNames("s.replace(/'/g, '') + s.replace(/`|\\/\\//, '') + html`<b>x</b>`")
    ).toEqual(['b']);
  });
});

describe('the place that is being written', () => {
  const written = (language: typeof jsx, code: string) => {
    const place = language.placeAt(...at(code));
    return place && { ...place, ...('element' in place && { element: place.element.name }) };
  };

  it.each([
    ['<|', { writes: 'tag', from: 1 }],
    ['<Card>\n  <|\n</Card>', { writes: 'tag', from: 10 }],
    ['<Card><Bu|', { writes: 'tag', from: 7 }],
    ['<Menu.It| />', { writes: 'tag', from: 1 }],
    ['<Button |', { writes: 'prop', from: 8, element: 'Button', prop: '' }],
    ['<Button disabled |', { writes: 'prop', from: 17, element: 'Button', prop: '' }],
    ['<Button label="a"\n  | />', { writes: 'prop', from: 20, element: 'Button', prop: '' }],
    [
      '<Card><Button var|iant /></Card>',
      { writes: 'prop', from: 14, element: 'Button', prop: 'variant' },
    ],
    ['<Button variant="|" />', { writes: 'text', from: 17, element: 'Button', prop: 'variant' }],
    [`<Button variant='pri|' />`, { writes: 'text', from: 17, element: 'Button', prop: 'variant' }],
  ])('of JSX at %s', (code, place) => {
    expect(written(jsx, code)).toEqual(place);
  });

  it.each([
    ['<|', { writes: 'tag', from: 1 }],
    ['<my-card><my-bu|', { writes: 'tag', from: 10 }],
    ['<Button |', { writes: 'prop', from: 8, element: 'Button', prop: '' }],
    ['<my-button la| />', { writes: 'prop', from: 11, element: 'my-button', prop: 'la' }],
    ['<my-button label="|">', { writes: 'text', from: 18, element: 'my-button', prop: 'label' }],
    [
      '<Button on={() => a > b} label="|" />',
      { writes: 'text', from: 32, element: 'Button', prop: 'label' },
    ],
  ])('of a template at %s', (code, place) => {
    expect(written(template, code)).toEqual(place);
  });

  it.each([
    'a <|',
    '</|',
    '<Card>|</Card>',
    '<Card>a|</Card>',
    '<Card></Ca|',
    '<Button label="a"| />',
    '<Button label=|"a" />',
    '<Button onClick={fo|} />',
    '<Button {...pr|} />',
    '<Card title={<b>a|</b>} />',
  ])('is none of JSX at %s', (code) => {
    expect(written(jsx, code)).toBeUndefined();
  });

  it.each([
    '<my-a>|</my-a>',
    '<my-a b="c"|>',
    '<A :cou| />',
    '<A :count="|" />',
    '<A @click="|" />',
    '<A b=c|>',
    '<A b="c {d|} e" />',
  ])('is none of a template at %s', (code) => {
    expect(written(template, code)).toBeUndefined();
  });

  it('names the element with the props its tag writes', () => {
    expect(jsx.placeAt(...at('<Button size="sm" disabled |>Save</Button>'))).toMatchObject({
      element: {
        name: 'Button',
        at: 0,
        props: { size: { value: 'sm' }, disabled: { value: true }, children: { value: 'Save' } },
      },
    });
  });
});

describe('a prop that is still to get its value', () => {
  it('is written around the place of its value, as text or as its dialect opens code', async () => {
    const braces = await codeLanguage({
      grammar: 'jsx',
      ...dialect,
      openAttribute: (prop) => [`${prop}={`, '}'],
    });

    expect(braces.openProp('label', 'text')).toEqual(['label="', '"']);
    expect(braces.openProp('count', 'code')).toEqual(['count={', '}']);
    expect(html.openProp('count', 'code')).toEqual(['count="', '"']);
  });

  it('is written for an event as its dialect listens to one', async () => {
    const bound = await codeLanguage({
      grammar: 'html',
      ...dialect,
      openAttribute: (prop, holds) => [`${holds === 'event' ? '@' : ':'}${prop}="`, '"'],
    });

    expect(bound.openProp('click', 'event')).toEqual(['@click="', '"']);
    expect(bound.openProp('count', 'code')).toEqual([':count="', '"']);
    expect(bound.openProp('label', 'text')).toEqual(['label="', '"']);
  });
});

describe('a dialect that names the content of a tag, and the names a tag finds its component by', () => {
  it('gives and writes what stands between the tags under its name', () => {
    expect(slotted.elementAt(...at('<my-card>|Hi</my-card>'))?.props).toEqual({
      default: { value: 'Hi' },
    });
    expect(slotted.withProp('<my-card>Hi</my-card>', 0, 'default', 'Bye')).toBe(
      '<my-card>Bye</my-card>'
    );
    expect([slotted.content, template.content]).toEqual(['default', 'children']);
  });

  it('finds the component of a tag by the names the dialect tries, in their order', () => {
    expect(slotted.component(tagged('my-card'), ['MyCard', 'Card'])).toBe('MyCard');
    expect(slotted.component(tagged('my-card'), ['MyCard', 'my-card'])).toBe('my-card');
    expect(slotted.component(tagged('my-card'), ['Card'])).toBeUndefined();
    expect(template.component(tagged('my-card'), ['MyCard'])).toBeUndefined();
  });

  it('takes the first element of a component by a name its tag finds it by', () => {
    expect(slotted.firstElement('<p /><my-card />', 'MyCard')?.name).toBe('my-card');
  });
});

describe('the language of a renderer', () => {
  it('is that of the dialect it registered, and none before it registered one', async () => {
    vi.stubGlobal(Symbol.for('storybook/code-element/dialect') as unknown as string, undefined);
    expect(await codeLanguage()).toBeUndefined();
    registerCodeDialect({ grammar: 'jsx', ...dialect });
    const language = await codeLanguage();
    expect(language?.elementAt('<A b={3} />', 1)?.props).toEqual({ b: { value: 3 } });
  });
});

describe('code that reads whole', () => {
  const typed = ' title="hi"';
  it.each([
    ['JSX', jsx, '<Card label="H" />', 5],
    ['a template', slotted, '<my-card label="H"></my-card>', 8],
  ] as const)(
    'reads %s whole at every key of an attribute, except while its quote is open',
    (_, language, code, at) => {
      for (let length = 1; length <= typed.length; length++) {
        const text = code.slice(0, at) + typed.slice(0, length) + code.slice(at);
        const open = /="[^"]*$/.test(typed.slice(0, length));
        expect(language.reads(text), text).toBe(!open && !typed.slice(0, length).endsWith('='));
        if (language.reads(text)) {
          // What the code says while it reads whole is never markup that an open quote swallowed.
          const values = Object.values(language.elementAt(text, 1)!.props).flatMap((prop) =>
            'value' in prop ? [String(prop.value)] : []
          );
          expect(
            values.filter((value) => /[<>"]/.test(value)),
            text
          ).toStrictEqual([]);
        }
      }
    }
  );
});

describe('code of each kind that reads whole', () => {
  it.each([
    [
      'JSX',
      jsx,
      '() => (\n  <Card title={"One"} {...args}>\n    <Button onClick={() => go()}>Go</Button>\n  </Card>\n)',
    ],
    [
      'Vue',
      slotted,
      '<my-card :count="3" @click="go" v-if="shown"><template #header>Hi</template></my-card>',
    ],
    [
      'Angular',
      html,
      '<button mat-button (click)="go()" [disabled]="busy" *ngIf="shown">Go</button>',
    ],
    [
      'Svelte',
      template,
      '{#if shown}<Button bind:value={value} onclick={() => go()}>Go</Button>{/if}',
    ],
    ['a mustache template', mustache, '<p class="{{tone}}">{{label}}</p>'],
    ['JSX with comments', jsx, '<Button>\n  {/* a note */}\n  {// a line\n  }\n  {}Go\n</Button>'],
  ] as const)('reads valid %s whole', (_, language, code) => {
    expect(language.reads(code)).toBe(true);
  });
});

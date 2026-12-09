import { describe, expect, it } from 'vitest';

import { codeLanguage } from 'storybook/internal/code-element';

import { codeDialect } from './code-dialect.ts';

const svelte = await codeLanguage(codeDialect);

// `|` marks the place in the markup that is read or written.
const element = (code: string) => svelte.elementAt(code.replace('|', ''), code.indexOf('|'));
const set = (code: string, prop: string, value: unknown) =>
  svelte.withProp(code.replace('|', ''), code.indexOf('|'), prop, value);

describe('the element at a place', () => {
  it('is the innermost one the place is in, with what its tag writes as values', () => {
    const code = `<ToggleGroup aria-label="Align" value={['center']}>
  <ToggleGroupItem value="left" disabled size={2}>
    Le|ft
  </ToggleGroupItem>
  <Icon />
</ToggleGroup>`;
    expect(element(code)).toEqual({
      name: 'ToggleGroupItem',
      at: code.indexOf('<ToggleGroupItem'),
      props: {
        value: { value: 'left' },
        disabled: { value: true },
        size: { value: 2 },
        children: { value: 'Left' },
      },
    });
    expect(svelte.firstElement(code.replace('|', ''), 'ToggleGroup')?.props).toEqual({
      'aria-label': { value: 'Align' },
      value: { value: ['center'] },
      children: { code: expect.stringContaining('<ToggleGroupItem') },
    });
  });

  it('is an element in a block, and one whose tag holds code with a `>` in it', () => {
    const code = `{#if a > b}\n  <Button| onclick={() => go(a > b)} label="Go" />\n{:else}\n  <Icon />\n{/if}`;
    expect(element(code)).toEqual({
      name: 'Button',
      at: code.indexOf('<Button'),
      props: { onclick: { code: '() => go(a > b)' }, label: { value: 'Go' } },
    });
    expect(svelte.firstElement(code.replace('|', ''), 'Icon')?.name).toBe('Icon');
  });
});

describe('what a tag gives', () => {
  it('is the value between braces where the markup writes one out, and the code where it does not', () => {
    const code = `<A| a={3} b={-1.5} c={false} d={null} e={{ k: 1, 'q': [true] }} f={() => 1} g={x} h={'it\\'s'} i="3" j=plain />`;
    expect(element(code)?.props).toEqual({
      a: { value: 3 },
      b: { value: -1.5 },
      c: { value: false },
      d: { value: null },
      e: { value: { k: 1, q: [true] } },
      f: { code: '() => 1' },
      g: { code: 'x' },
      h: { value: "it's" },
      i: { value: '3' },
      j: { value: 'plain' },
    });
  });

  it('is code for a variable named as its prop, a directive and text with code in it', () => {
    const code = `<A| {label} {...rest} bind:value={name} on:click={go} class:active={on} class="a {b ? "c" : "d"}" />`;
    expect(element(code)?.props).toEqual({
      label: { code: 'label' },
      'bind:value': { code: 'name' },
      'on:click': { code: 'go' },
      'class:active': { code: 'on' },
      class: { code: 'a {b ? "c" : "d"}' },
    });
  });

  it('is a component named as an element html closes by itself', () => {
    const code = '<Link to="/"><Input| size="sm">Name</Input></Link>';
    expect(element(code)?.props).toEqual({ size: { value: 'sm' }, children: { value: 'Name' } });
    expect(set(code, 'children', 'Email')).toBe(
      '<Link to="/"><Input size="sm">Email</Input></Link>'
    );
    expect(svelte.firstElement('<Textarea><Button size="sm" /></Textarea>', 'Button')?.at).toBe(10);
  });

  it('is read past a comment with a quote in its code', () => {
    expect(element(`<A| onclick={() => go() /* don't */} size="sm">Save</A>`)?.props).toEqual({
      onclick: { code: `() => go() /* don't */` },
      size: { value: 'sm' },
      children: { value: 'Save' },
    });
  });

  it('is the text between its tags as children, and one expression there as its value', () => {
    expect(element('<A|>a &lt; b</A>')?.props.children).toEqual({ value: 'a < b' });
    expect(element(`<A|>{"a < b"}</A>`)?.props.children).toEqual({ value: 'a < b' });
    expect(element('<A|>{label}</A>')?.props.children).toEqual({ code: 'label' });
    expect(element('<A|>Hello {name}</A>')?.props.children).toEqual({ code: 'Hello {name}' });
    expect(element('<A|>{#snippet icon()}<b>i</b>{/snippet}</A>')?.props.children).toEqual({
      code: '{#snippet icon()}<b>i</b>{/snippet}',
    });
    expect(element('<A|>{@render children?.()}</A>')?.props.children).toEqual({
      code: '@render children?.()',
    });
  });
});

describe('the markup with a prop written', () => {
  it('writes a prop as Svelte writes it: bare, quoted or between braces', () => {
    expect(set('<A| />', 'size', 'sm')).toBe('<A size="sm" />');
    expect(set('<A| />', 'disabled', true)).toBe('<A disabled />');
    expect(set('<A| />', 'disabled', false)).toBe('<A disabled={false} />');
    expect(set('<A| />', 'count', 3)).toBe('<A count={3} />');
    expect(set('<A| />', 'label', 'say "hi"')).toBe(`<A label={"say \\"hi\\""} />`);
    expect(set('<A| />', 'value', ['a', { b: 1 }])).toBe(`<A value={["a", { b: 1 }]} />`);
    expect(set('<A|>x</A>', 'size', 'sm')).toBe('<A size="sm">x</A>');
  });

  it('writes a prop the tag has in its place, however the tag gives it', () => {
    expect(set('<A| count={3} wide />', 'count', 4)).toBe('<A count={4} wide />');
    expect(set('<A| {label} wide />', 'label', 'Go')).toBe('<A label="Go" wide />');
    expect(set('<A| onclick={() => go(a > b)} size="sm" />', 'size', undefined)).toBe(
      '<A onclick={() => go(a > b)} />'
    );
  });

  it('gives a new prop a line of its own in a tag with a prop a line', () => {
    expect(set('<A|\n  size="sm"\n  {...rest}\n/>', 'count', 3)).toBe(
      '<A\n  size="sm"\n  {...rest}\n  count={3}\n/>'
    );
  });

  it('writes text between the tags, and opens a tag that closes itself for it', () => {
    expect(set('<A|>\n  Save\n</A>', 'children', 'Go')).toBe('<A>\n  Go\n</A>');
    expect(set('<A|>Save</A>', 'children', 'a < b')).toBe(`<A>{"a < b"}</A>`);
    expect(set('<A| size="sm" />', 'children', 'Save')).toBe('<A size="sm">Save</A>');
    expect(set('<A|><b>Save</b></A>', 'children', 'x')).toBeUndefined();
    expect(set('<A|>Hello {name}</A>', 'children', 'x')).toBeUndefined();
  });

  it('writes nothing for a value markup has no code for', () => {
    expect(set('<A| />', 'onclick', () => {})).toBeUndefined();
  });

  it('writes nothing into a tag whose code is still being typed', () => {
    const code = '<A| onclick={() => go(a > b) size="sm">Save</A>';
    expect(set(code, 'children', 'Go')).toBeUndefined();
    expect(set(code, 'size', 'lg')).toBeUndefined();
  });

  it.each([
    'sm',
    'say "hi"',
    "it's a\nline & {more}",
    3,
    -1.5,
    true,
    false,
    null,
    ['a', { b: 1 }],
    { 'a-b': [true, null], c: 'd' },
  ])('reads %j back as it was written', (value) => {
    const code = set('<A| />', 'prop', value)!;
    expect(svelte.elementAt(code, 0)?.props.prop).toEqual({ value });
  });

  it.each(['Save', 'a < b & c', '{braces}'])('reads the children %j back', (value) => {
    const code = set('<A|></A>', 'children', value)!;
    expect(svelte.elementAt(code, 0)?.props.children).toEqual({ value });
  });
});

describe('the place that is being written', () => {
  const written = (code: string) => {
    const place = svelte.placeAt(code.replace('|', ''), code.indexOf('|'));
    return place && { ...place, ...('element' in place && { element: place.element.name }) };
  };

  it.each([
    ['{#if args.on}\n  <Bu|\n{/if}', { writes: 'tag', from: 17 }],
    ['<Button {label} |', { writes: 'prop', from: 16, element: 'Button', prop: '' }],
    [
      '<Button onclick={() => a > b} size="|" />',
      { writes: 'text', from: 36, element: 'Button', prop: 'size' },
    ],
  ])('is read at %s', (code, place) => {
    expect(written(code)).toEqual(place);
  });

  it.each(['<Button onclick={fo|} />', '<Button {lab|} />', '<p>{args.la|}</p>'])(
    'is none at %s',
    (code) => {
      expect(written(code)).toBeUndefined();
    }
  );

  it('names a prop the tag writes by its variable alone', () => {
    expect(svelte.placeAt('<Button {label} />', 16)).toMatchObject({
      element: { props: { label: { code: 'label' } } },
    });
  });
});

describe('a prop that is still to get its value', () => {
  it('is opened with quotes for text and with braces for code', () => {
    expect(svelte.openProp('label', 'text')).toEqual(['label="', '"']);
    expect(svelte.openProp('onclick', 'event')).toEqual(['onclick={', '}']);
  });
});

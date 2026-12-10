import { describe, expect, it } from 'vitest';

import { codeLanguage } from 'storybook/internal/code-element';

import { codeDialect } from './code-dialect.ts';

const html = await codeLanguage(codeDialect);

// `|` marks the place in the html that is read or written.
const element = (code: string) => html.elementAt(code.replace('|', ''), code.indexOf('|'));
const set = (code: string, prop: string, value: unknown) =>
  html.withProp(code.replace('|', ''), code.indexOf('|'), prop, value);

describe('the element at a place', () => {
  it('is the innermost one the place is in, with the text its attributes hold', () => {
    const code = `<toggle-group aria-label="Align" value='["center"]'>
  <toggle-item value="left" disabled size="2">
    Le|ft
  </toggle-item>
  <my-icon></my-icon>
</toggle-group>`;
    expect(element(code)).toEqual({
      name: 'toggle-item',
      at: code.indexOf('<toggle-item'),
      props: {
        value: { value: 'left' },
        disabled: { value: true },
        size: { value: '2' },
        'default-slot': { value: 'Left' },
      },
    });
    expect(html.firstElement(code.replace('|', ''), 'toggle-group')?.props).toEqual({
      'aria-label': { value: 'Align' },
      value: { value: '["center"]' },
      'default-slot': { code: expect.stringContaining('<toggle-item') },
    });
  });

  it('is an element after a comment or a script with code that does not end', () => {
    const code =
      '<!-- ${ -->\n<script>const s = "${";</script>\n<my-button| label="Go"></my-button>';
    expect(element(code)?.props).toEqual({ label: { value: 'Go' } });
  });

  it('is an element of a lit template, whatever its bindings hold', () => {
    const code =
      '() => html`<my-button| ${ref(button)} label=${label} .items=${[1, 2]} ?disabled=${a > b} @click=${() => go()} count=${3} class="a ${b}">${label}</my-button>`';
    expect(element(code)).toEqual({
      name: 'my-button',
      at: code.indexOf('<my-button'),
      props: {
        label: { code: 'label' },
        items: { code: '[1, 2]' },
        disabled: { code: 'a > b' },
        '@click': { code: '() => go()' },
        count: { value: 3 },
        class: { code: 'a ${b}' },
        'default-slot': { code: 'label' },
      },
    });
  });
});

describe('the html with an attribute written', () => {
  it('writes an attribute as html holds it: the name alone, or text between quotes', () => {
    expect(set('<my-a|></my-a>', 'size', 'sm')).toBe('<my-a size="sm"></my-a>');
    expect(set('<my-a|></my-a>', 'disabled', true)).toBe('<my-a disabled></my-a>');
    expect(set('<my-a|></my-a>', 'count', 3)).toBe('<my-a count="3"></my-a>');
    expect(set('<my-a|></my-a>', 'label', 'say "hi" & <wave>')).toBe(
      '<my-a label="say &quot;hi&quot; &amp; &lt;wave>"></my-a>'
    );
    expect(set('<my-a|></my-a>', 'items', ['a', { b: 1 }])).toBe(
      `<my-a items="[&quot;a&quot;,{&quot;b&quot;:1}]"></my-a>`
    );
  });

  it('leaves out an attribute that is false, and takes out one the tag has', () => {
    expect(set('<my-a| disabled label="x"></my-a>', 'disabled', false)).toBe(
      '<my-a label="x"></my-a>'
    );
    expect(set('<my-a| disabled label="x"></my-a>', 'label', undefined)).toBe(
      '<my-a disabled></my-a>'
    );
    expect(set('<my-a|></my-a>', 'disabled', false)).toBeUndefined();
  });

  it('gives a new attribute a line of its own in a tag with an attribute a line', () => {
    expect(set('<my-a|\n  size="sm"\n  wide\n></my-a>', 'count', 3)).toBe(
      '<my-a\n  size="sm"\n  wide\n  count="3"\n></my-a>'
    );
  });

  it('writes text between the tags', () => {
    expect(set('<my-a|>\n  Save\n</my-a>', 'default-slot', 'a < b & c')).toBe(
      '<my-a>\n  a &lt; b &amp; c\n</my-a>'
    );
    expect(set('<my-a|><b>Save</b></my-a>', 'default-slot', 'x')).toBeUndefined();
    expect(set('<input| disabled>', 'default-slot', 'x')).toBeUndefined();
  });

  it('writes no code into a lit template, and leaves a binding of lit as it is', () => {
    const code = '() => html`<my-a| .items=${[1]} ?disabled=${true}>Go</my-a>`';
    expect(set(code, 'label', 'a `b` ${c}')).toBe(
      '() => html`<my-a .items=${[1]} ?disabled=${true} label="a &#96;b&#96; &#36;{c}">Go</my-a>`'
    );
    expect(set(code, 'default-slot', 'a `b` ${c}')).toBe(
      '() => html`<my-a .items=${[1]} ?disabled=${true}>a &#96;b&#96; &#36;{c}</my-a>`'
    );
    expect(set(code, 'label', 'C:\\new')).toContain('label="C:&#92;new"');
    expect(set(code, '@click', 'go')).toBeUndefined();
  });

  it('gives a tag the attributes of its element, and nothing it gives another way', () => {
    const category = (name?: string) => ({ table: name ? { category: name } : {} });
    expect(html.gives('count', category('attributes'))).toBe(true);
    // A declared attribute whose name ends as a category's key does, and one the tag writes.
    expect(html.gives('has-slot', category('attributes'))).toBe(true);
    expect(html.gives('data-state', category())).toBe(true);
    // A category a story names to group its rows, and a prop its element does not document.
    expect(html.gives('count', category('Appearance'))).toBe(true);
    expect(html.gives('class', category())).toBe(true);
    expect(html.gives('items', category('properties'))).toBe(false);
    for (const [key, of] of [
      ['default-slot', 'slots'],
      ['value-part', 'css shadow parts'],
      ['at-max-state', 'css states'],
      ['change-event', 'events'],
      ['--accent', 'css custom properties'],
    ]) {
      expect(html.gives(key, category(of))).toBe(false);
    }
    expect(html.gives('--accent', category())).toBe(false);
    // The attribute `value` next to a property `value`: the tag says `value`, not its key.
    expect(html.gives('value-attr', category('attributes'))).toBe(false);
  });

  it('writes nothing for a value html has no text for', () => {
    expect(set('<my-a|></my-a>', 'onclick', () => {})).toBeUndefined();
    expect(set('<my-a|></my-a>', 'default-slot', { a: 1 })).toBeUndefined();
  });

  it.each(['sm', 'say "hi"', `both " and ' & <more>`, 'a\nline', 'a `b` ${c}', 'C:\\new', true])(
    'reads %j back as it was written',
    (value) => {
      const code = set('<my-a|></my-a>', 'prop', value)!;
      expect(html.elementAt(code, 0)?.props.prop).toEqual({ value });
    }
  );

  it.each([
    [3, '3'],
    [-1.5, '-1.5'],
    [['a', { b: 1 }], '["a",{"b":1}]'],
  ])('reads %j back as the text %j', (value, text) => {
    const code = set('<my-a|></my-a>', 'prop', value)!;
    expect(html.elementAt(code, 0)?.props.prop).toEqual({ value: text });
  });

  it.each(['Save', 'a < b & c', '{braces}', 'a `b` ${c}'])(
    'reads the children %j back',
    (value) => {
      const code = set('<my-a|></my-a>', 'default-slot', value)!;
      expect(html.elementAt(code, 0)?.props['default-slot']).toEqual({ value });
    }
  );
});

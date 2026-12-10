// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';

import { codeLanguage } from 'storybook/internal/code-element';

import { codeDialect } from './code-dialect.ts';

const angular = await codeLanguage(codeDialect);

// `|` marks the place in the template that is read or written.
const element = (code: string) => angular.elementAt(code.replace('|', ''), code.indexOf('|'));
const set = (code: string, prop: string, value: unknown) =>
  angular.withProp(code.replace('|', ''), code.indexOf('|'), prop, value);

describe('the element at a place', () => {
  it('is the innermost one the place is in, with what its tag writes as values', () => {
    const code = `<sb-toggle-group aria-label="Align" [value]="['center']">
  <sb-toggle-item value="left" disabled [size]="2">
    Le|ft
  </sb-toggle-item>
  <sb-icon />
</sb-toggle-group>`;
    expect(element(code)).toEqual({
      name: 'sb-toggle-item',
      at: code.indexOf('<sb-toggle-item'),
      props: {
        value: { value: 'left' },
        disabled: { value: '' },
        size: { value: 2 },
        children: { value: 'Left' },
      },
    });
    expect(angular.firstElement(code.replace('|', ''), 'sb-toggle-group')?.props).toEqual({
      'aria-label': { value: 'Align' },
      value: { value: ['center'] },
      children: { code: expect.stringContaining('<sb-toggle-item') },
    });
  });

  it('is an element in a block of the template', () => {
    const code = '@if (a > b) {\n  <sb-button| [label]="label" />\n} @else {\n  <sb-icon />\n}';
    expect(element(code)).toEqual({
      name: 'sb-button',
      at: code.indexOf('<sb-button'),
      props: { label: { code: 'label' } },
    });
    expect(angular.firstElement(code.replace('|', ''), 'sb-icon')?.name).toBe('sb-icon');
  });
});

describe('what a tag gives', () => {
  it('is the value an input binding writes out, and the code of any other', () => {
    const code = `<sb-a| [a]="3" [b]="-1.5" [c]="false" [d]="null" [e]="{k: 1, 'q': [true]}" [f]="format" [g]="count | number" [h]="'it\\'s'" [i]="undefined" j="3" />`;
    expect(element(code)?.props).toEqual({
      a: { value: 3 },
      b: { value: -1.5 },
      c: { value: false },
      d: { value: null },
      e: { value: { k: 1, q: [true] } },
      f: { code: 'format' },
      g: { code: 'count | number' },
      h: { value: "it's" },
      i: { value: undefined },
      j: { value: '3' },
    });
  });

  it('is code for an output and a binding both ways, and else under the name it is written with', () => {
    const code = `<sb-a| (pressed)="pressed($event)" [(value)]="name" *ngIf="on" #ref [class.active]="on" [attr.role]="'tab'" />`;
    expect(element(code)?.props).toEqual({
      pressed: { code: 'pressed($event)' },
      value: { code: 'name' },
      '*ngIf': { code: 'on' },
      '#ref': { code: '' },
      '[class.active]': { code: 'on' },
      '[attr.role]': { code: "'tab'" },
    });
  });

  it('is read with the entities an attribute holds', () => {
    expect(element(`<sb-a| a="x &amp; y" [b]="['say &quot;hi&quot;']" />`)?.props).toEqual({
      a: { value: 'x & y' },
      b: { value: ['say "hi"'] },
    });
  });

  it('is the text between its tags as children, and code where Angular reads more than text', () => {
    expect(element('<sb-a|>a &lt; b &#123;c&#125;</sb-a>')?.props.children).toEqual({
      value: 'a < b {c}',
    });
    expect(element('<sb-a|>{{ label }}</sb-a>')?.props.children).toEqual({
      code: '{{ label }}',
    });
    expect(element('<sb-a|>@if (on) { On } @else { Off }</sb-a>')?.props.children).toEqual({
      code: '@if (on) { On } @else { Off }',
    });
  });
});

describe('the template with a prop written', () => {
  it('writes text as an attribute, and any other value as an input binding', () => {
    expect(set('<sb-a| />', 'size', 'sm')).toBe('<sb-a size="sm" />');
    expect(set('<sb-a| />', 'label', 'say "hi"')).toBe(`<sb-a [label]="'say &quot;hi&quot;'" />`);
    expect(set('<sb-a| />', 'label', '{{ x }}')).toBe(`<sb-a [label]="'{{ x }}'" />`);
    expect(set('<sb-a| />', 'disabled', true)).toBe('<sb-a [disabled]="true" />');
    expect(set('<sb-a| />', 'count', 3)).toBe('<sb-a [count]="3" />');
    expect(set('<sb-a| />', 'value', ['a', { b: 1 }])).toBe(`<sb-a [value]="['a', {b: 1}]" />`);
    expect(set('<sb-a|></sb-a>', 'size', 'sm')).toBe('<sb-a size="sm"></sb-a>');
  });

  it('writes a prop the tag has in its place, whether it is bound or not', () => {
    expect(set('<sb-a| [count]="3" wide />', 'count', 4)).toBe('<sb-a [count]="4" wide />');
    expect(set(`<sb-a| [size]="'sm'" />`, 'size', 'lg')).toBe('<sb-a size="lg" />');
    expect(set('<sb-a| size="sm" wide />', 'size', undefined)).toBe('<sb-a wide />');
  });

  it('gives a new prop a line of its own in a tag with a prop a line', () => {
    expect(set(`<sb-a|\n  [size]="'sm'"\n  (pressed)="pressed($event)"\n/>`, 'count', 3)).toBe(
      `<sb-a\n  [size]="'sm'"\n  (pressed)="pressed($event)"\n  [count]="3"\n/>`
    );
  });

  it('writes text between the tags, and opens a tag that closes itself for it', () => {
    expect(set('<sb-a|>\n  Save\n</sb-a>', 'children', 'a < b')).toBe(
      '<sb-a>\n  a &lt; b\n</sb-a>'
    );
    expect(set('<sb-a| />', 'children', 'Save')).toBe('<sb-a>Save</sb-a>');
    expect(set('<sb-a|><b>Save</b></sb-a>', 'children', 'x')).toBeUndefined();
    expect(set('<sb-a|>{{ label }}</sb-a>', 'children', 'x')).toBeUndefined();
  });

  it('writes nothing for a value a template has no code for', () => {
    expect(set('<sb-a| />', 'pressed', () => {})).toBeUndefined();
    expect(set('<sb-a| />', 'children', '{{ braces }}')).toBeUndefined();
    expect(set('<sb-a| />', 'children', { a: 1 })).toBeUndefined();
  });

  it.each([
    'sm',
    'say "hi"',
    `both " and ' &amp; more`,
    'a\nline',
    3,
    -1.5,
    true,
    false,
    null,
    ['a', { b: 1 }],
    { 'a-b': [true, null], c: 'say "hi" & more' },
  ])('reads %j back as it was written', (value) => {
    const code = set('<sb-a| />', 'prop', value)!;
    expect(angular.elementAt(code, 0)?.props.prop).toEqual({ value });
  });

  it.each(['Save', 'a < b & c', '{braces} @ $'])('reads the children %j back', (value) => {
    const code = set('<sb-a|></sb-a>', 'children', value)!;
    expect(angular.elementAt(code, 0)?.props.children).toEqual({ value });
  });
});

describe('a prop that is still to get its value', () => {
  it('binds code, and an output its event', () => {
    expect(angular.openProp('size', 'text')).toEqual(['size="', '"']);
    expect(angular.openProp('count', 'code')).toEqual(['[count]="', '"']);
    expect(angular.openProp('pressed', 'event')).toEqual(['(pressed)="', '"']);
  });
});

describe('a template', () => {
  it('says no args, which the render of its story draws it with', () => {
    expect(angular.takesArgs('<sb-a [label]="label" />')).toBe(false);
    expect(codeDialect.drawnByRender).toBe(true);
  });

  it('writes no flag bare, which would give the empty string', () => {
    expect(angular.flags).toBe(false);
  });
});

describe('what a tag gives', () => {
  it('is an input or an output of its component, and nothing else of its props table', () => {
    const of = (category?: string) => ({ name: 'x', table: category ? { category } : undefined });
    expect(angular.gives('label', of('inputs'))).toBe(true);
    expect(angular.gives('clicked', of('outputs'))).toBe(true);
    expect(angular.gives('aria-label', of())).toBe(true);
    expect(angular.gives('classes', of('properties'))).toBe(false);
    expect(angular.gives('focus', of('methods'))).toBe(false);
  });

  it('is nothing its props table hides, which completions do not offer either', () => {
    const hidden = { name: 'x', table: { disable: true } };
    expect(angular.gives('children', hidden)).toBe(false);
    expect(angular.gives('sbAction', hidden)).toBe(false);
  });
});

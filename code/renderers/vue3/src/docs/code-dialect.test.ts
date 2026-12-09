import { describe, expect, it } from 'vitest';

import { h } from 'vue';

import { codeLanguage } from 'storybook/internal/code-element';

import { codeDialect } from './code-dialect.ts';

const vue = await codeLanguage(codeDialect);

// `|` marks the place in the template that is read or written.
const element = (code: string) => vue.elementAt(code.replace('|', ''), code.indexOf('|'));
const set = (code: string, prop: string, value: unknown) =>
  vue.withProp(code.replace('|', ''), code.indexOf('|'), prop, value);

describe('the element at a place', () => {
  it('is the innermost one the place is in, with what its tag writes as values', () => {
    const code = `<ToggleGroup aria-label="Align" :model-value="['center']">
  <ToggleGroupItem value="left" disabled :size="2">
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
        default: { value: 'Left' },
      },
    });
    expect(vue.firstElement(code.replace('|', ''), 'ToggleGroup')?.props).toEqual({
      'aria-label': { value: 'Align' },
      modelValue: { value: ['center'] },
      default: { code: expect.stringContaining('<ToggleGroupItem') },
    });
  });

  it('is an element that closes itself, not the one after it', () => {
    expect(element('<Icon| /><Label>Name</Label>')?.props).toEqual({});
    expect(vue.firstElement('<Icon /><Label>Name</Label>', 'Label')?.at).toBe(8);
  });

  it('is a component named as an element html closes by itself', () => {
    const code = '<Link to="/"><Input| size="sm">Name</Input></Link>';
    expect(element(code)?.props).toEqual({ size: { value: 'sm' }, default: { value: 'Name' } });
    expect(set(code, 'default', 'Email')).toBe(
      '<Link to="/"><Input size="sm">Email</Input></Link>'
    );
    expect(element('<input| size="sm"><b>Name</b>')?.props).toEqual({ size: { value: 'sm' } });
  });
});

describe('what a tag gives', () => {
  it('is the value a binding writes out, and the code of any other', () => {
    const code = `<A| :a="3" :b="-1.5" :c="false" :d="null" :e="{ k: 1, 'q': [true] }" :f="() => 1" :g="x" v-bind:h="'it\\'s'" i="3" />`;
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
    });
  });

  it('is code under its event for a listener, and under its prop for a two-way binding', () => {
    const code = `<A| @click="go($event)" v-on:update:model-value="set" v-model="name" v-model:checked="on" />`;
    expect(element(code)?.props).toEqual({
      click: { code: 'go($event)' },
      'update:modelValue': { code: 'set' },
      modelValue: { code: 'name' },
      checked: { code: 'on' },
    });
    expect(element(`<A| @click.stop.prevent="go" v-model.trim="name" />`)?.props).toEqual({
      click: { code: 'go' },
      modelValue: { code: 'name' },
    });
  });

  it('is code under the name it is written with for a directive and a slot', () => {
    const code = `<A| v-if="on" @[event]="go" #header="{ item }" :[key]="1" v-bind="rest" />`;
    expect(element(code)?.props).toEqual({
      'v-if': { code: 'on' },
      '@[event]': { code: 'go' },
      '#header': { code: '{ item }' },
      ':[key]': { code: '1' },
    });
  });

  it('is the variable of its name for a binding without a value', () => {
    expect(element('<A| :count :model-value />')?.props).toEqual({
      count: { code: 'count' },
      modelValue: { code: 'modelValue' },
    });
  });

  it('is read with the entities an attribute holds', () => {
    expect(element(`<A| a="x &amp; y" :b="['say &quot;hi&quot;']" />`)?.props).toEqual({
      a: { value: 'x & y' },
      b: { value: ['say "hi"'] },
    });
  });

  it('is the text in its default slot, and an interpolation there as its value', () => {
    expect(element('<A|>a &lt; b</A>')?.props.default).toEqual({ value: 'a < b' });
    expect(element(`<A|>{{ ' padded ' }}</A>`)?.props.default).toEqual({ value: ' padded ' });
    expect(element('<A|>{{ a < b }}</A>')?.props.default).toEqual({ code: 'a < b' });
    expect(element('<A|>Hello {{ name }}</A>')?.props.default).toEqual({
      code: 'Hello {{ name }}',
    });
    expect(element('<A|><template #header>Hi</template></A>')?.props.default).toEqual({
      code: '<template #header>Hi</template>',
    });
  });
});

describe('the template with a prop written', () => {
  it('writes a prop as Vue writes it: bare, quoted or bound', () => {
    expect(set('<A| />', 'size', 'sm')).toBe('<A size="sm" />');
    expect(set('<A| />', 'disabled', true)).toBe('<A disabled />');
    expect(set('<A| />', 'disabled', false)).toBe('<A :disabled="false" />');
    expect(set('<A| />', 'count', 3)).toBe('<A :count="3" />');
    expect(set('<A| />', 'value', ['a', { b: 1 }])).toBe(`<A :value="['a', { b: 1 }]" />`);
    expect(set('<A|>x</A>', 'size', 'sm')).toBe('<A size="sm">x</A>');
  });

  it('writes a prop the tag has in its place, however the tag names it', () => {
    expect(set('<A| :count="3" wide />', 'count', 4)).toBe('<A :count="4" wide />');
    expect(set('<A| v-bind:model-value="3" />', 'modelValue', 'x')).toBe('<A modelValue="x" />');
    expect(set('<A| size="sm" />', 'size', 2)).toBe('<A :size="2" />');
    expect(set('<A| size="sm" wide />', 'size', undefined)).toBe('<A wide />');
  });

  it('gives a new prop a line of its own in a tag with a prop a line', () => {
    expect(set('<A|\n  size="sm"\n  wide\n/>', 'count', 3)).toBe(
      '<A\n  size="sm"\n  wide\n  :count="3"\n/>'
    );
  });

  it('writes text in the default slot, and opens a tag that closes itself for it', () => {
    expect(set('<A|>\n  Save\n</A>', 'default', 'a < b')).toBe('<A>\n  a &lt; b\n</A>');
    expect(set('<A| size="sm" />', 'default', 'Save')).toBe('<A size="sm">Save</A>');
    expect(set('<A|><b>Save</b></A>', 'default', 'x')).toBeUndefined();
  });

  it('writes nothing for a value a template has no code for', () => {
    expect(set('<A| />', 'onClick', () => {})).toBeUndefined();
    expect(set('<A| />', 'icon', h('b'))).toBeUndefined();
  });

  it.each([
    'sm',
    'say "hi"',
    `both " and ' & more`,
    'a\nline',
    3,
    -1.5,
    true,
    false,
    null,
    ['a', { b: 1 }],
    { 'a-b': [true, null], c: 'say "hi" & more' },
  ])('reads %j back as it was written', (value) => {
    const code = set('<A| />', 'prop', value)!;
    expect(vue.elementAt(code, 0)?.props.prop).toEqual({ value });
  });

  it.each(['Save', 'a < b & c', '{{ braces }}', ' padded '])(
    'reads the children %j back',
    (value) => {
      const code = set('<A|></A>', 'default', value)!;
      expect(vue.elementAt(code, 0)?.props.default).toEqual({ value });
    }
  );
});

describe('a prop that is still to get its value', () => {
  it('binds code with `:` and listens to an event with `@`', () => {
    expect(vue.openProp('items', 'code')).toEqual([':items="', '"']);
    expect(vue.openProp('click', 'event')).toEqual(['@click="', '"']);
    expect(vue.openProp('label', 'text')).toEqual(['label="', '"']);
  });
});

describe('the component of a tag', () => {
  const tag = (name: string) => ({ name, at: 0, props: {} });

  it('is found as Vue finds it: by the tag, in camelCase, then in PascalCase', () => {
    expect(vue.component(tag('my-page'), ['MyPage'])).toBe('MyPage');
    expect(vue.component(tag('my-page'), ['MyPage', 'myPage'])).toBe('myPage');
    expect(vue.component(tag('MyPage'), ['MyPage'])).toBe('MyPage');
    expect(vue.component(tag('my-page'), ['Page'])).toBeUndefined();
  });

  it('is none for a tag of one lowercase word, which Vue draws as an element of HTML or SVG', () => {
    expect(vue.component(tag('button'), ['Button', 'button'])).toBeUndefined();
    expect(vue.component(tag('switch'), ['Switch'])).toBeUndefined();
  });
});

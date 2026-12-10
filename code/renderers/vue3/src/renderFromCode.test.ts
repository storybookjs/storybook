// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ArgsStoryFn, RenderContext, StoryContext } from 'storybook/internal/types';

import { defineComponent, h, nextTick, onMounted, reactive, ref } from 'vue';

import { render as defaultRender, renderToCanvas } from './render.ts';
import { renderFromCode } from './renderFromCode.ts';
import type { VueRenderer } from './types.ts';

const Button = defineComponent({
  props: ['label'],
  emits: ['press'],
  template: `<button @click="$emit('press')">{{ label }}</button>`,
});
const Field = defineComponent({
  props: ['modelValue'],
  emits: ['update:modelValue'],
  template: `<input :value="modelValue" @input="$emit('update:modelValue', $event.target.value)" />`,
});
// A component that holds whether it is open, as a menu or a dialog does.
const Toggle = defineComponent({
  setup: () => ({ open: ref(false) }),
  template: `<button @click="open = !open">{{ open ? 'open' : 'closed' }}</button>`,
});
const Card = defineComponent({ template: `<div class="card"><slot /></div>` });
const Broken = defineComponent({
  render() {
    throw new Error('Broken cannot be drawn');
  },
});
// A story file has a `meta` at its top, which is also the name of an HTML element, and may import
// lodash as `_` or jQuery as `$`.
const scope = {
  Button,
  Field,
  Broken,
  Toggle,
  Card,
  GREETING: 'Hello',
  meta: { component: Button },
  _: {},
  $: {},
};

type Render = ArgsStoryFn<VueRenderer>;

const ownTemplate: Render = () => ({
  components: { OnlyOfTheStory: Button },
  setup() {
    const count = ref(0);
    return { count, add: () => count.value++ };
  },
  template: '<OnlyOfTheStory :label="count" @press="add" />',
});

const onError = vi.fn();
const showException = vi.fn();
// As the preview asks, with an `onError` of each edit's own.
const compile = (code: string, render: Render = defaultRender) =>
  renderFromCode(code, { scope, render, onError: (...said) => onError(...said) }) as Render;

let canvas: HTMLElement;
let teardown: () => void;

// Draws the story as the preview does: in place, by the render of its file or of typed code.
const draw = async (render: Render, args: Record<string, unknown> = {}) => {
  const storyContext = {
    id: 'button--default',
    canvasElement: canvas,
    component: Button,
    args,
    globals: {},
    originalStoryFn: render,
  } as unknown as StoryContext<VueRenderer>;
  teardown = await renderToCanvas(
    {
      id: storyContext.id,
      storyContext,
      storyFn: () => render(storyContext.args, storyContext),
      forceRemount: false,
      showMain: () => {},
      showException,
    } as unknown as RenderContext<VueRenderer>,
    canvas
  );
  await nextTick();
  return canvas.innerHTML;
};

beforeEach(() => {
  onError.mockClear();
  showException.mockClear();
  canvas = document.createElement('div');
  teardown = () => {};
});

afterEach(() => teardown());

describe('renderFromCode', () => {
  it('draws a typed template with the names the file of the story hands out', async () => {
    const warn = vi.spyOn(console, 'warn');

    const html = await draw(compile('<Button :label="GREETING + \'!\'" />'));

    expect(html).toBe('<button>Hello!</button>');
    expect(warn).not.toHaveBeenCalled();
  });

  it('draws in place of a story that its component and args draw, and draws that again', async () => {
    expect(await draw(defaultRender, { label: 'From args' })).toBe('<button>From args</button>');

    expect(await draw(compile('<Button label="Typed" />'), { label: 'From args' })).toBe(
      '<button>Typed</button>'
    );
    expect(await draw(defaultRender, { label: 'From args' })).toBe('<button>From args</button>');
  });

  it('names the args of the story, and writes one a `v-model` binds', async () => {
    const args = { label: 'An arg', modelValue: 'before' };
    await draw(compile('<Button :label="modelValue" /><Field v-model="modelValue" />'), args);
    const input = canvas.querySelector('input')!;

    expect(canvas.querySelector('button')!.textContent).toBe('before');

    input.value = 'after';
    input.dispatchEvent(new Event('input'));
    await nextTick();

    expect(args.modelValue).toBe('after');
    expect(canvas.querySelector('button')!.textContent).toBe('after');
  });

  it('keeps what the story has besides its template: its setup and its components', async () => {
    await draw(
      compile('<p>{{ count }}</p><OnlyOfTheStory label="Add" @press="add" />', ownTemplate)
    );
    canvas.querySelector('button')!.click();
    await nextTick();

    expect(canvas.innerHTML).toBe('<p>1</p><button>Add</button>');
  });

  it('follows the state of a setup that returns a reactive object', async () => {
    const reactiveSetup: Render = () => ({
      setup: () => reactive({ count: 0 }),
      template: '<p>{{ count }}</p>',
    });
    await draw(compile('<Button :label="count" @press="count++" />', reactiveSetup));
    canvas.querySelector('button')!.click();
    await nextTick();

    expect(canvas.innerHTML).toBe('<button>1</button>');
  });

  it('draws in place of a story that is a vnode', async () => {
    const vnode = (() => h(Button, { label: 'A vnode' })) as unknown as Render;

    expect(await draw(compile('<Button label="Typed" />', vnode))).toBe('<button>Typed</button>');
  });

  it('draws the next edit in place of the one before', async () => {
    await draw(compile('<Button label="one" />'));

    expect(await draw(compile('<Button label="two" />'))).toBe('<button>two</button>');
  });

  it("keeps what the story's setup holds from one edit to the next", async () => {
    await draw(compile('<OnlyOfTheStory label="Add" @press="add" />', ownTemplate));
    canvas.querySelector('button')!.click();
    await nextTick();

    expect(await draw(compile('<p>{{ count }}</p>', ownTemplate))).toBe('<p>1</p>');
  });

  it('keeps what the components of the template hold from one edit to the next', async () => {
    await draw(compile('<div><Toggle /></div>'));
    canvas.querySelector('button')!.click();
    await nextTick();

    expect(await draw(compile('<div class="a"><Toggle /></div>'))).toBe(
      '<div class="a"><button>open</button></div>'
    );
    expect(await draw(compile('<div class="b"><p v-if="true">If</p><Toggle /></div>'))).toBe(
      '<div class="b"><p>If</p><button>open</button></div>'
    );
    expect(
      await draw(compile('<div class="b"><i v-for="n in 2" :key="n">{{ n }}</i><Toggle /></div>'))
    ).toBe('<div class="b"><i>1</i><i>2</i><button>open</button></div>');
    // Another element in its place is another element, also to Vue.
    expect(await draw(compile('<section><Toggle /></section>'))).toBe(
      '<section><button>closed</button></section>'
    );
  });

  it('keeps what a component in a slot holds, and draws what the slot holds besides', async () => {
    await draw(compile('<Card><b>One</b><Toggle /></Card>'));
    canvas.querySelector('button')!.click();
    await nextTick();

    expect(await draw(compile('<Card><i>Two</i><Toggle /></Card>'))).toBe(
      '<div class="card"><i>Two</i><button>open</button></div>'
    );
  });

  it('draws what an edit changes of an element that also binds a value', async () => {
    await draw(compile('<p class="a" :title="GREETING">One</p>'));

    expect(await draw(compile('<p class="b" :title="GREETING">Two</p>'))).toBe(
      '<p class="b" title="Hello">Two</p>'
    );
  });

  it('draws what an edit changes in a slot', async () => {
    await draw(compile('<Card><p v-if="GREETING">A</p><b :title="GREETING">B</b></Card>'));

    expect(
      await draw(compile('<Card><b title="x" :id="GREETING">C</b><p v-if="GREETING">D</p></Card>'))
    ).toBe('<div class="card"><b title="x" id="Hello">C</b><p>D</p></div>');
  });

  it('keeps what the components in a `<Suspense>` hold', async () => {
    await draw(compile('<Suspense><div><p :id="GREETING">A</p><Toggle /></div></Suspense>'));
    canvas.querySelector('button')!.click();
    await nextTick();

    expect(await draw(compile('<Suspense><div class="x"><Toggle /></div></Suspense>'))).toBe(
      '<div class="x"><button>open</button></div>'
    );
  });

  it('keeps the drawing and what its components hold where an edit throws while it is drawn', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await draw(compile('<div><Toggle /></div>'));
    canvas.querySelector('button')!.click();
    await nextTick();

    expect(await draw(compile('<div><Toggle />{{ GREETING.no.such }}</div>'))).toBe(
      '<div><button>open</button></div>'
    );
    expect(onError).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledWith(expect.any(TypeError), { drawing: true });
    expect(await draw(compile('<div class="x"><Toggle /></div>'))).toBe(
      '<div class="x"><button>open</button></div>'
    );
  });

  it('keeps what a root holds when text after it makes the template a fragment', async () => {
    await draw(compile('<Toggle />'));
    canvas.querySelector('button')!.click();
    await nextTick();

    expect(await draw(compile('<Toggle />\nafter'))).toBe('<button>open</button> after');
  });

  it('draws the story as its file does where the first edit throws, and keeps it for the next', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect(await draw(compile('<NoSuchThing />', ownTemplate))).toBe('<button>0</button>');
    expect(onError).toHaveBeenCalledWith(expect.any(Error), { drawing: true });
    canvas.querySelector('button')!.click();
    await nextTick();

    expect(await draw(compile('<NoSuchThing>y</NoSuchThing>', ownTemplate))).toBe(
      '<button>1</button>'
    );
    // The state of the story's setup, which the first edit that draws keeps.
    expect(await draw(compile('<OnlyOfTheStory :label="count" @press="add" />', ownTemplate))).toBe(
      '<button>1</button>'
    );
  });

  it('keeps what the items of a `v-for` root hold when text after it is typed', async () => {
    await draw(compile('<Toggle v-for="i in 2" :key="i" />'));
    canvas.querySelectorAll('button').forEach((button) => button.click());
    await nextTick();

    expect(await draw(compile('<Toggle v-for="i in 2" :key="i" />\nafter'))).toBe(
      '<button>open</button><button>open</button> after'
    );
  });

  it('reports what the edit drawn now throws, also where its code was typed before', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const code = '<p>{{ label.toUpperCase() }}</p>';
    const before = vi.fn();
    const now = vi.fn();
    const typed = (onError: () => void) =>
      renderFromCode(code, { scope, render: defaultRender, onError }) as Render;

    await draw(typed(before), { label: 'a' });
    // The same code again, as after an edit between them that did not compile.
    const again = typed(now);
    await draw(again, { label: 'b' });
    await draw(again, {});

    expect(before).not.toHaveBeenCalled();
    expect(now).toHaveBeenCalled();
  });

  it('draws an edit on each canvas with a cache of its own', async () => {
    const edit = compile('<p v-once>{{ label }}</p>');
    await draw(edit, { label: 'One' });
    const [first, drawnFirst] = [canvas, teardown];
    canvas = document.createElement('div');

    expect(await draw(edit, { label: 'Two' })).toBe('<p>Two</p>');
    expect(first.innerHTML).toBe('<p>One</p>');
    drawnFirst();
  });

  it('draws what an edit changes in the fallback of a slot', async () => {
    const Slotted: Render = () => ({ template: '<div><slot /></div>' });
    await draw(compile('<div><slot><p class="a" :id="GREETING">A</p></slot></div>', Slotted));

    expect(
      await draw(compile('<div><slot><p class="b" :id="GREETING">B</p></slot></div>', Slotted))
    ).toBe('<div><p class="b" id="Hello">B</p></div>');
  });

  it('draws what an edit puts in a `v-once`', async () => {
    await draw(compile('<p v-once>One</p>'));

    expect(await draw(compile('<p v-once>Two</p>'))).toBe('<p>Two</p>');
  });

  it("keeps the data of a story's own component from one edit to the next", async () => {
    const counter: Render = () => ({
      data: () => ({ count: 0 }),
      template: '<button @click="count++">{{ count }}</button>',
    });
    await draw(compile('<button @click="count++">{{ count }}</button>', counter));
    canvas.querySelector('button')!.click();
    await nextTick();

    expect(await draw(compile('<p>{{ count }}</p>', counter))).toBe('<p>1</p>');
  });

  it('reports what the edit drawn now throws to that edit', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const before = vi.fn();
    await draw(
      renderFromCode('<Button label="one" />', {
        scope,
        render: defaultRender,
        onError: before,
      }) as Render
    );

    await draw(compile('<Broken />'));

    expect(onError).toHaveBeenCalledWith(new Error('Broken cannot be drawn'));
    expect(before).not.toHaveBeenCalled();
  });

  it('takes a template that starts with `#` as text', async () => {
    expect(await draw(compile('#first'))).toBe('#first');
  });

  it.each([
    ['<Button label="a"', 'Unexpected EOF in tag. (1:18)', 1],
    ['<div>\n  <Button label="a" /\n</div>', "Illegal '/' in tags. (2:21)", 2],
    ['<div>\n  <Button label="a" />', 'Element is missing end tag. (1:1)', 1],
  ])('says where %j does not compile, and on which line', (code, message, codeLine) => {
    expect(() => compile(code)).toThrow(
      expect.objectContaining({ name: 'SyntaxError', message, codeLine })
    );
  });

  it('throws for an expression that is no JavaScript', () => {
    expect(() => compile('<Button :label="1 +" />')).toThrow(SyntaxError);
  });

  it.each([
    ['<div>\n  <p>{{ GREETING + }}</p>\n</div>', 2],
    ['<div>\n  <Button label="a" />\n  <Button :label="GREETING +" />\n</div>', 3],
    ['<div>\n  <p v-for="n in [1, 2" :key="n">{{ n }}</p>\n</div>', 2],
    ['<div @click="go(); stop()">\n  <p>{{ GREETING. }}</p>\n</div>', 2],
    ['<div>\n  <p v-if="GREETING ===">a</p>\n</div>', 2],
    ['<div>\n  <p v-if="GREETING">a</p>\n  <p v-else-if="GREETING ===">b</p>\n</div>', 3],
    ['<div>\n  <p v-for="(n m) in [1]">{{ n }}</p>\n</div>', 2],
    ['<div>\n  <p :[GREETING+]="1">a</p>\n</div>', 2],
    ['<div>\n  <p @click="if (GREETING) go()">a</p>\n</div>', 2],
    ['<div>\n  <p @click=" ">a</p>\n  <p>{{ GREETING + }}</p>\n</div>', 3],
    [
      '<div>\n  <p v-on="{ \'click\': () => { go(); stop() } }">a</p>\n  <p>{{ GREETING + }}</p>\n</div>',
      3,
    ],
  ])('names the line of the expression that is no JavaScript: %s', (code, line) => {
    expect(() => compile(code)).toThrow(expect.objectContaining({ codeLine: line }));
  });

  // A production build of Vue's compiler leaves these unsaid, as a built Storybook runs it.
  it.each([
    ['a tag a quote leaves open, as it is typed', '<Input type="email" title=" />', 1],
    ['a tag left open at the end', '<div>\n  <p>a</p>\n</div>\n<Button', 4],
    ['a comment left open at the end', '<div>a</div>\n<!-- note', 2],
    ['an attribute named with a quote', '<div>\n  <p " class="a">a</p>\n</div>', 2],
    ['an attribute named with a leading `=`', '<p =a>a</p>', 1],
    [
      'a tag left open after the last one, of which a build draws the `/`',
      '<p>a</p>\n<Foo.Bar /',
      2,
    ],
    ['a tag left open after text, which a build draws with it', '<p>a</p>\nafter <Foo.Bar /', 2],
    [
      'an attribute that follows the one before it without a space',
      '<p class="a"data-x="b">a</p>',
      1,
    ],
    ['a `<` that starts no tag yet', '<div>\n  <p>a</p>\n  <\n</div>', 3],
    ['a `<` that starts no tag yet, at the end', '<p>a</p>\n<', 2],
  ])('does not compile %s, and names its line', (_, code, codeLine) => {
    expect(() => compile(code)).toThrow(expect.objectContaining({ name: 'SyntaxError', codeLine }));
  });

  it.each([
    ['a `<` in an expression', "<p :title=\"1 < 2 ? 'a' : 'b'\">{{ 1 < 2 }}</p>"],
    ['a comment at the end', '<div>a</div>\n<!-- note -->'],
    ['a `<` written as `&lt;`', '<p>1 &lt; 2</p>'],
    ['a `<` in the text of a textarea', '<textarea>1 < 2</textarea>'],
    ['a `<` in the middle of text', '<p>1 < 2</p>'],
    ['text with a comment in it, which a build leaves out', '<p>Hello <!-- name --> world</p>'],
    ['text alone', 'Hello'],
  ])('compiles %s', (_, code) => {
    expect(() => compile(code)).not.toThrow();
  });

  it("reports a component's tag that the story knows no component by, with its line", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    await draw(compile('<div>\n  <Button label="a" />\n</div>'));
    await draw(compile('<div>\n  <Button label="a" />\n  <NoSuchThing />\n</div>'));

    expect(onError).toHaveBeenCalledWith(
      new Error('`<NoSuchThing>` on line 3 is no component this story knows.'),
      { drawing: true }
    );
  });

  it('reports a tag with a dot, which a template compiled in a browser reads as one name', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    await draw(compile('<div>\n  <Button label="a" />\n</div>'));
    await draw(compile('<div>\n  <Button label="a" />\n  <GREETING.length />\n</div>'));

    expect(onError).toHaveBeenCalledWith(
      new Error('`<GREETING.length>` on line 3 is no component this story knows.'),
      { drawing: true }
    );
  });

  it('knows the components of a mixin of the story, as Vue does', async () => {
    const html = await draw(
      compile('<FromMixin label="m" />', () => ({
        mixins: [{ components: { FromMixin: Button } }],
        template: '<FromMixin label="own" />',
      }))
    );

    expect(onError).not.toHaveBeenCalled();
    expect(html).toBe('<button>m</button>');
  });

  it('knows the tags of the components the story registers, and leaves a custom element be', async () => {
    const html = await draw(
      compile(
        '<div><OnlyOfTheStory label="a" /><Only-of-the-story label="c" /><my-element /><Transition><b>b</b></Transition><!-- <Nope /> --></div>',
        ownTemplate
      )
    );

    expect(onError).not.toHaveBeenCalled();
    expect(html).toBe(
      '<div><button>a</button><button>c</button><my-element></my-element><b>b</b><!-- <Nope /> --></div>'
    );
  });

  it('reports code that throws when it is drawn, in place of showing an exception', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

    const html = await draw(compile('<Broken />'));

    expect(html).toBe('<!---->');
    expect(onError).toHaveBeenCalledWith(new Error('Broken cannot be drawn'));
    expect(logged).toHaveBeenCalledWith(new Error('Broken cannot be drawn'));
    expect(showException).not.toHaveBeenCalled();
  });

  it("reports what a hook of the story's own setup throws for what the edit wrote", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const focused: Render = () => ({
      setup() {
        const input = ref<HTMLInputElement>();
        onMounted(() => input.value!.focus());
        return { input };
      },
      template: '<input ref="input" />',
    });

    await draw(compile('<input />', focused));

    expect(onError).toHaveBeenCalledWith(expect.any(TypeError));
    expect(showException).not.toHaveBeenCalled();
  });

  it('reports what an event handler of typed code throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await draw(compile('<Button label="Throw" @press="GREETING.missing()" />'));

    canvas.querySelector('button')!.click();

    expect(onError).toHaveBeenCalledWith(expect.any(TypeError));
    expect(showException).not.toHaveBeenCalled();
  });
});

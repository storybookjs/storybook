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
const compile = (code: string, render: Render = defaultRender) =>
  renderFromCode(code, { scope, render, onError }) as Render;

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

  it('PROTOTYPE: keeps what a child component holds from one edit to the next', async () => {
    const Toggle = defineComponent({
      setup() {
        const open = ref(false);
        return { open };
      },
      template: `<button @click="open = !open">{{ open ? 'open' : 'closed' }}</button>`,
    });
    const own: Render = () => ({ components: { Toggle }, setup: () => ({ cls: ref('a') }), template: '<Toggle />' });
    const typed = (code: string) =>
      renderFromCode(code, { scope: { ...scope, Toggle }, render: own, onError }) as Render;
    await draw(typed('<div class="x"><Toggle /></div>'));
    canvas.querySelector('button')!.click();
    await nextTick();
    const steps = [
      '<div class="y" :title="cls"><Toggle /></div>',
      '<div><p v-if="true">if</p><Toggle /></div>',
      '<div><span v-for="i in 2" :key="i">{{ i }}</span><Toggle /></div>',
      '<div :class="cls"><Toggle @click="cls = \'b\'" /></div>',
      '<section><Toggle /></section>',
      '<div><BaseSlot><Toggle /></BaseSlot></div>',
    ];
    for (const step of steps) console.log(JSON.stringify(step), '=>', await draw(typed(step)));
  });
});

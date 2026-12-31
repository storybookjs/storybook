// @vitest-environment happy-dom
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import type {
  Args,
  DecoratorFunction,
  Globals,
  LegacyStoryFn,
  RenderContext,
  StoryContext,
  StrictArgTypes,
} from 'storybook/internal/types';

import { expectTypeOf } from 'expect-type';
import {
  type Component,
  computed,
  createApp,
  defineComponent,
  h,
  KeepAlive,
  nextTick,
  onActivated,
  onDeactivated,
  reactive,
  ref,
  resolveComponent,
  type VNode,
} from 'vue';

import { decorateStory } from './decorateStory.ts';
import { render, renderToCanvas, updateArgs } from './render.ts';
import type { VueRenderer } from './types.ts';

describe('Render Story', () => {
  it('update reactive Args updateArgs()', () => {
    const reactiveArgs = reactive({ argFoo: 'foo', argBar: 'bar' }); // get reference to reactiveArgs or create a new one;
    expectTypeOf(reactiveArgs).toMatchTypeOf<Record<string, any>>();
    expectTypeOf(reactiveArgs).toEqualTypeOf<{ argFoo: string; argBar: string }>();

    const newArgs = { argFoo: 'foo2', argBar: 'bar2' };
    updateArgs(reactiveArgs, newArgs);
    expectTypeOf(reactiveArgs).toEqualTypeOf<{ argFoo: string; argBar: string }>();
    expect(reactiveArgs).toEqual({ argFoo: 'foo2', argBar: 'bar2' });
  });

  it('update reactive Args component inherit objectArg updateArgs()', () => {
    const reactiveArgs = reactive({ objectArg: { argFoo: 'foo', argBar: 'bar' } }); // get reference to reactiveArgs or create a new one;
    expectTypeOf(reactiveArgs).toMatchTypeOf<Record<string, any>>();
    expectTypeOf(reactiveArgs).toEqualTypeOf<{ objectArg: { argFoo: string; argBar: string } }>();

    const newArgs = { argFoo: 'foo2', argBar: 'bar2' };
    updateArgs<Args>(reactiveArgs, newArgs);
    expectTypeOf(reactiveArgs).toEqualTypeOf<{ objectArg: { argFoo: string; argBar: string } }>();
    expect(reactiveArgs).toEqual({
      argFoo: 'foo2',
      argBar: 'bar2',
    });
  });

  it('update reactive Args component inherit objectArg', () => {
    const reactiveArgs = reactive({ objectArg: { argFoo: 'foo' } }); // get reference to reactiveArgs or create a new one;
    expectTypeOf(reactiveArgs).toMatchTypeOf<Record<string, any>>();
    expectTypeOf(reactiveArgs).toEqualTypeOf<{ objectArg: { argFoo: string } }>();

    const newArgs = { argFoo: 'foo2', argBar: 'bar2' };
    updateArgs<Args>(reactiveArgs, newArgs);
    expect(reactiveArgs).toEqual({ argFoo: 'foo2', argBar: 'bar2' });
  });

  it('update reactive Args component 2 object args  ->  updateArgs()', () => {
    const reactiveArgs = reactive({
      objectArg: { argFoo: 'foo' },
      objectArg2: { argBar: 'bar' },
    }); // get reference to reactiveArgs or create a new one;
    expectTypeOf(reactiveArgs).toMatchTypeOf<Record<string, any>>();
    expectTypeOf(reactiveArgs).toEqualTypeOf<{
      objectArg: { argFoo: string };
      objectArg2: { argBar: string };
    }>();

    const newArgs = { argFoo: 'foo2', argBar: 'bar2' };
    updateArgs<Args>(reactiveArgs, newArgs);

    expect(reactiveArgs).toEqual({
      argFoo: 'foo2',
      argBar: 'bar2',
    });
  });

  it('update reactive Args component object with object  ->  updateArgs()', () => {
    const reactiveArgs = reactive({
      objectArg: { argFoo: 'foo' },
    }); // get reference to reactiveArgs or create a new one;
    expectTypeOf(reactiveArgs).toMatchTypeOf<Record<string, any>>();
    expectTypeOf(reactiveArgs).toEqualTypeOf<{
      objectArg: { argFoo: string };
    }>();

    const newArgs = { objectArg: { argFoo: 'bar' } };
    updateArgs(reactiveArgs, newArgs);

    expect(reactiveArgs).toEqual({ objectArg: { argFoo: 'bar' } });
  });

  it('update reactive Args component no arg with all args -> updateArgs()', () => {
    const reactiveArgs = reactive({ objectArg: { argFoo: 'foo' } }); // get reference to reactiveArgs or create a new one;
    expectTypeOf(reactiveArgs).toMatchTypeOf<Record<string, any>>();
    expectTypeOf(reactiveArgs).toEqualTypeOf<{
      objectArg: { argFoo: string };
    }>();

    const newArgs = { objectArg: { argFoo: 'bar' } };
    updateArgs(reactiveArgs, newArgs);

    expect(reactiveArgs).toEqual({ objectArg: { argFoo: 'bar' } });
  });

  it('clears all args when nextArgs is empty -> updateArgs()', () => {
    const reactiveArgs = reactive({ argFoo: 'foo', argBar: 'bar' });
    updateArgs(reactiveArgs, {} as any);
    expect(reactiveArgs).toEqual({});
  });

  it('update reactive Globals', async () => {
    const reactiveGlobals = reactive<Globals>({ theme: 'light', locale: 'en' });

    let observedTheme: string | undefined;
    const watcher = computed(() => {
      observedTheme = reactiveGlobals.theme as string;
      return reactiveGlobals.theme;
    });

    expect(watcher.value).toBe('light');
    expect(observedTheme).toBe('light');

    updateArgs<Globals>(reactiveGlobals, { theme: 'dark', locale: 'en' });

    expect(watcher.value).toBe('dark');
    expect(observedTheme).toBe('dark');
    expect(reactiveGlobals).toEqual({ theme: 'dark', locale: 'en' });
  });
});

describe('render slots', () => {
  const Layout = defineComponent({ props: ['label', 'is-open'], render: () => null });
  const args = {
    label: 'Storybook',
    isOpen: true,
    onClick: () => {},
    default: () => 'Default slot',
    footer: h('p', 'Footer'),
  };
  const slotNames = (argTypes: StrictArgTypes = {}) => {
    const storyFn = render(args, {
      id: 'layout--default',
      component: Layout,
      argTypes,
    } as unknown as StoryContext<VueRenderer>) as () => VNode;
    const vnode = storyFn();
    return Object.keys((vnode.children ?? {}) as object).filter((key) => !key.startsWith('_'));
  };

  it('passes every arg that is neither a declared prop nor a listener as a slot', () => {
    expect(slotNames()).toEqual(['default', 'footer']);
  });

  it('passes an arg named like a declared prop to the prop, even with a slot argType', () => {
    expect(slotNames({ label: { name: 'label', table: { category: 'slots' } } })).toEqual([
      'default',
      'footer',
    ]);
  });
});

describe('renderToCanvas', () => {
  it('ends on showException when a decorator throws during mount', async () => {
    const error = new Error('Story did something wrong');
    const storyContext = { args: {}, globals: {} } as unknown as StoryContext<VueRenderer>;
    const storyFn = decorateStory(
      () => ({ render: () => null }),
      [
        () => {
          throw error;
        },
      ]
    );
    const calls: unknown[][] = [];
    // Vue warns that the app has no render function once its setup throws.
    vi.spyOn(console, 'warn').mockImplementationOnce(() => {});

    const teardown = await renderToCanvas(
      {
        id: 'error-story',
        storyContext,
        storyFn: () => storyFn(storyContext),
        forceRemount: true,
        showMain: () => calls.push(['showMain']),
        showException: (e: Error) => calls.push(['showException', e]),
      } as unknown as RenderContext<VueRenderer>,
      document.createElement('div')
    );
    teardown();

    expect(calls.at(-1)).toEqual(['showException', error]);
  });

  it('shows main again when an args update repairs a component that threw on mount', async () => {
    const Label = defineComponent({
      props: ['label'],
      render() {
        if (this.label === 'boom') {
          throw new Error('Story did something wrong');
        }
        return h('span', this.label);
      },
    });
    const calls: string[] = [];
    const renderContext = (args: Args, forceRemount: boolean) => {
      const storyContext = {
        id: 'label--default',
        component: Label,
        args,
        argTypes: {},
        globals: {},
      } as unknown as StoryContext<VueRenderer>;
      return {
        id: 'label--default',
        storyContext,
        storyFn: () => render(storyContext.args, storyContext),
        forceRemount,
        showMain: () => calls.push('showMain'),
        showException: () => calls.push('showException'),
      } as unknown as RenderContext<VueRenderer>;
    };
    const canvasElement = document.createElement('div');

    await renderToCanvas(renderContext({ label: 'boom' }, true), canvasElement);
    const teardown = await renderToCanvas(
      renderContext({ label: 'Repaired' }, false),
      canvasElement
    );
    await nextTick();

    expect(canvasElement.textContent).toBe('Repaired');
    teardown();
    expect(calls).toEqual(['showMain', 'showException', 'showMain']);
  });
});

describe('decorateStory', () => {
  const mountDecorated = (
    storyFn: LegacyStoryFn<VueRenderer>,
    decorator: DecoratorFunction<VueRenderer>
  ) => {
    const storyContext = { args: {}, globals: {} } as unknown as StoryContext<VueRenderer>;
    const decorated = decorateStory(storyFn, [decorator])(storyContext);
    const canvasElement = document.createElement('div');
    const app = createApp({ render: () => h(decorated) });
    app.mount(canvasElement);
    onTestFinished(() => app.unmount());
    return canvasElement;
  };

  it('keeps the story alive when a decorator wraps it in <KeepAlive>', async () => {
    const calls: string[] = [];
    const story = defineComponent({
      setup() {
        const count = ref(0);
        onActivated(() => calls.push('activated'));
        onDeactivated(() => calls.push('deactivated'));
        return () => h('button', { onClick: () => count.value++ }, String(count.value));
      },
    });
    const Placeholder = defineComponent({ render: () => h('span', 'hidden') });
    const showStory = ref(true);

    const canvasElement = mountDecorated(
      () => story,
      () => ({
        render: () =>
          h(KeepAlive, null, [showStory.value ? h(resolveComponent('story')) : h(Placeholder)]),
      })
    );
    await nextTick();
    canvasElement.querySelector('button')!.click();
    await nextTick();

    showStory.value = false;
    await nextTick();
    expect(canvasElement.textContent).toBe('hidden');

    showStory.value = true;
    await nextTick();
    expect(canvasElement.textContent).toBe('1');
    expect(calls).toEqual(['activated', 'deactivated', 'activated']);
  });

  it('renders the story returned by a storyFn call made in the decorator setup', () => {
    // The story reads its args when storyFn runs, so only the story from the latest call has them.
    const storyFn: LegacyStoryFn<VueRenderer> = ({ args }) => {
      const label = args.label ?? 'initial';
      return { render: () => h('p', label) };
    };

    const canvasElement = mountDecorated(storyFn, (decoratedStoryFn) => ({
      setup() {
        decoratedStoryFn({ args: { label: 'updated' } });
      },
      render: () => h(resolveComponent('story')),
    }));

    expect(canvasElement.textContent).toBe('updated');
  });

  it('passes only class, style and listeners from the story tag to the story', () => {
    const story = defineComponent({
      inheritAttrs: false,
      render() {
        return h('p', Object.keys(this.$attrs).sort().join(','));
      },
    });

    const canvasElement = mountDecorated(
      () => story,
      () => ({
        render: () =>
          h(resolveComponent('story'), {
            class: 'wrapped',
            style: 'color: red',
            onClick: () => {},
            title: 'not passed',
          }),
      })
    );

    expect(canvasElement.textContent).toBe('class,onClick,style');
  });
});

describe('renderToCanvas on a globals change', () => {
  const Counter = defineComponent({
    data: () => ({ count: 0 }),
    render() {
      return h('button', { onClick: () => this.count++ }, `count ${this.count}`);
    },
  });
  type Decorator = Parameters<typeof decorateStory>[1][number];
  const themeInTemplate: Decorator = (_, { globals }) => ({
    template: `<div>${globals.theme} <story /></div>`,
  });
  const reactiveTheme: Decorator = (_, { globals }) => ({
    setup: () => ({ globals }),
    template: '<div>{{ globals.theme }} <story /></div>',
  });

  const functionalWrapper: Decorator = (story) => {
    const Story = story();
    return () => h('section', h(Story as Component));
  };

  const setup = async (viewMode: string, ...decorators: Decorator[]) => {
    const canvasElement = document.createElement('div');
    const renderStory = async (theme: string, args: Args = {}, forceRemount = false) => {
      const storyContext = {
        id: 'counter--default',
        viewMode,
        component: Counter,
        args,
        globals: { theme },
      } as unknown as StoryContext<VueRenderer>;
      const storyFn = decorateStory(
        (context) => render(context.args, context as StoryContext<VueRenderer>),
        decorators
      );
      const renderContext = {
        id: 'counter--default',
        storyContext,
        storyFn: () => storyFn(storyContext),
        forceRemount,
        showMain: () => {},
        showException: () => {},
      } as unknown as RenderContext<VueRenderer>;
      const teardown = await renderToCanvas(renderContext, canvasElement);
      onTestFinished(teardown);
      await nextTick();
      return canvasElement.textContent;
    };

    await renderStory('light', {}, true);
    canvasElement.querySelector('button')!.click();
    await nextTick();
    return renderStory;
  };

  it.each(['docs', 'story'])('renders a changed template in %s view mode', async (viewMode) => {
    const renderStory = await setup(viewMode, themeInTemplate);
    expect(await renderStory('dark')).toBe('dark count 0');
  });

  it.each(['docs', 'story'])(
    'keeps state when only args change in %s view mode',
    async (viewMode) => {
      const renderStory = await setup(viewMode, themeInTemplate);
      expect(await renderStory('light', { title: 'New' })).toBe('light count 1');
    }
  );

  it('renders a changed template inside a functional decorator', async () => {
    const renderStory = await setup('story', themeInTemplate, functionalWrapper);
    expect(await renderStory('dark')).toBe('dark count 0');
  });

  it('keeps state on the canvas when the template stays the same', async () => {
    const renderStory = await setup('story', reactiveTheme);
    expect(await renderStory('dark')).toBe('dark count 1');
  });

  it('calls the story once for a globals change in docs', async () => {
    const decorator = vi.fn(themeInTemplate);
    const renderStory = await setup('docs', decorator);
    decorator.mockClear();

    await renderStory('dark');

    expect(decorator).toHaveBeenCalledOnce();
  });
});

it('decorateStory accepts a story that returns nothing', () => {
  const storyFn = decorateStory(() => undefined as any, []);
  expect(() => storyFn({} as StoryContext<VueRenderer>)).not.toThrow();
});

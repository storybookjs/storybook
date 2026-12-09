import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fn } from 'storybook/test';
import { flushSync } from 'svelte';

import type { Args, ArgsStoryFn, RenderContext, StoryContext } from 'storybook/internal/types';

import type { Component } from 'svelte';

import Button from './__test__/Button.svelte';
import Layout from './__test__/Layout.svelte';
import { renderToCanvas } from './render.ts';
import { renderFromCode } from './renderFromCode.ts';
import type { SvelteRenderer } from './types.ts';

const storyContext = { id: 'story' } as StoryContext<SvelteRenderer>;

const onError = vi.fn();
// Typed markup draws the story itself, so the render of the story's file is not read.
const fileRender: ArgsStoryFn<SvelteRenderer> = () => ({});
const compile = (code: string, scope: Record<string, unknown>) =>
  renderFromCode(code, { scope, render: fileRender, onError });

beforeEach(() => {
  onError.mockClear();
});

async function draw(
  render: ArgsStoryFn<SvelteRenderer>,
  args: Args = {},
  canvasElement = document.createElement('div')
) {
  await renderToCanvas(
    {
      storyContext,
      storyFn: () => render(args, storyContext),
      forceRemount: false,
      showMain: () => {},
    } as RenderContext<SvelteRenderer>,
    canvasElement
  );
  return canvasElement;
}

describe('renderFromCode', () => {
  it('draws a component the story file names', async () => {
    const canvas = await draw(compile('<Button label="Typed" />', { Button }));

    expect(canvas.querySelector('button')?.textContent?.trim()).toBe('Typed');
  });

  it("takes over from the file's render in its canvas, and gives it back", async () => {
    const file: ArgsStoryFn<SvelteRenderer> = (args) => ({
      Component: Button as Component<Args>,
      props: args,
    });
    const canvas = await draw(file, { label: 'From the file' });

    await draw(compile('<Button label="Typed" />', { Button }), {}, canvas);
    expect(canvas.querySelector('button')?.textContent?.trim()).toBe('Typed');

    await draw(file, { label: 'From the file' }, canvas);
    expect(canvas.querySelector('button')?.textContent?.trim()).toBe('From the file');
  });

  it('follows the args when they change', async () => {
    const render = compile('<Button {...args} /><p>{args.label}</p>', { Button });
    const canvas = await draw(render, { label: 'First' });

    await draw(render, { label: 'Second' }, canvas);

    expect(canvas.querySelector('button')?.textContent?.trim()).toBe('Second');
    expect(canvas.querySelector('p')?.textContent).toBe('Second');
  });

  it('passes children and a snippet to a component', async () => {
    const canvas = await draw(
      compile(
        `<Layout title="Title">
          <p>Body</p>
          {#snippet footer(year)}<small>{year}</small>{/snippet}
        </Layout>`,
        { Layout }
      )
    );

    expect(canvas.querySelector('h1')?.textContent).toBe('Title');
    expect(canvas.querySelector('p')?.textContent).toBe('Body');
    expect(canvas.querySelector('small')?.textContent).toBe('2026');
  });

  it('runs a handler from the args and one that is typed', async () => {
    const clicked = vi.fn();
    const typed = vi.fn();
    const canvas = await draw(
      compile(
        '<Button label="One" clicked={args.clicked} /><button id="typed" onclick={() => typed(1)}>Two</button>',
        { Button, typed }
      ),
      { clicked }
    );
    document.body.append(canvas);

    canvas.querySelector('button')?.click();
    canvas.querySelector<HTMLButtonElement>('#typed')?.click();

    expect(clicked).toHaveBeenCalledOnce();
    expect(typed).toHaveBeenCalledWith(1);
    canvas.remove();
  });

  it('scopes a typed style to the markup', async () => {
    const canvas = await draw(
      compile('<p class="note">Styled</p><style>.note { color: red; }</style>', {})
    );

    expect(canvas.querySelector('p')?.className).toMatch(/^note svelte-/);
  });

  it('reads TypeScript in an expression', async () => {
    const canvas = await draw(compile('<p>{(args.label as string).toUpperCase()}</p>', {}), {
      label: 'typed',
    });

    expect(canvas.querySelector('p')?.textContent).toBe('TYPED');
  });

  it('keeps a name of the story file that the compiler would use itself', async () => {
    const canvas = await draw(compile('<p>{root}</p>', { root: 'kept' }));

    expect(canvas.querySelector('p')?.textContent).toBe('kept');
  });

  it('lets a typed snippet have a name of the story file', async () => {
    const canvas = await draw(
      compile('{#snippet header()}<h1>Typed</h1>{/snippet}{@render header()}', {
        header: 'of the story file',
      })
    );

    expect(canvas.querySelector('h1')?.textContent).toBe('Typed');
  });

  it('draws text that reads like the code the compiler writes', async () => {
    const text = "import 'svelte/internal/client';\nexport default function Typed";
    const canvas = await draw(compile(`<pre>\n${text}\n</pre>`, {}));

    expect(canvas.querySelector('pre')?.textContent?.trim()).toBe(text);
  });

  it('throws with the line of the markup when it does not compile', () => {
    expect(() => compile('<Button label="Typed" />\n<p>{#if}</p>', { Button })).toThrow(
      expect.objectContaining({ name: 'SyntaxError', message: 'Expected whitespace', codeLine: 2 })
    );
  });

  it('names the last line where the code ended too soon', () => {
    expect(() => compile('<p>\n{name', {})).toThrow(expect.objectContaining({ codeLine: 2 }));
  });

  it('throws for markup that brings a script of its own', () => {
    expect(() => compile('<script>let count = $state(0);</script>{count}', {})).toThrow(
      SyntaxError
    );
  });

  it('hands what drawing throws to onError, and draws nothing of it', async () => {
    const canvas = await draw(compile('<p>Before</p><Unknown />', { Button }));

    expect(onError).toHaveBeenLastCalledWith(new ReferenceError('Unknown is not defined'));
    expect(canvas.querySelector('p')).toBeNull();
  });

  it('draws the edit before again after an edit that threw', async () => {
    const before = compile('<p>Before</p>', {});
    const canvas = await draw(before);
    await draw(compile('<Unknown />', {}), {}, canvas);

    await draw(before, {}, canvas);

    expect(canvas.querySelector('p')?.textContent).toBe('Before');
  });

  it('names a spy it gives a prop of a component after the prop, and keeps a name it has', async () => {
    const spy = fn();
    const named = fn().mockName('named');
    await draw(
      compile('<Button label="A" clicked={spy} />\n<Button label="B" clicked={named} />', {
        Button,
        spy,
        named,
      })
    );

    expect([spy.getMockName(), named.getMockName()]).toEqual(['clicked', 'named']);
  });

  it('keeps what hangs on a component it names spies for', async () => {
    const Tabs = Object.assign((...args: Parameters<typeof Layout>) => Layout(...args), {
      Panel: Button,
    });
    const canvas = await draw(
      compile('<Tabs>Shell</Tabs>\n<Tabs.Panel label="Panel" clicked={fn()} />', { Tabs, fn })
    );

    expect(onError).not.toHaveBeenCalled();
    expect(canvas.querySelector('button')?.textContent?.trim()).toBe('Panel');
  });

  it('names a spy given beside spread args', async () => {
    const spy = fn();
    await draw(compile('<Button {...args} clicked={spy} />', { Button, spy }), { label: 'A' });

    expect(spy.getMockName()).toBe('clicked');
  });

  it('reads and binds the state of the instance script of its file, afresh at each edit', async () => {
    const scope = { __instanceScript: "let name = $state('Ada');" };
    const canvas = await draw(compile('<input bind:value={name} /><p>{name}</p>', scope));
    const input = canvas.querySelector('input')!;
    expect(input.value).toBe('Ada');

    input.value = 'Grace';
    input.dispatchEvent(new Event('input'));
    flushSync();
    expect(canvas.querySelector('p')?.textContent).toBe('Grace');

    await draw(compile('<p>{name}</p>', scope), {}, canvas);
    expect(canvas.querySelector('p')?.textContent).toBe('Ada');
  });

  it('leaves out an instance script that typed markup cannot have', async () => {
    const canvas = await draw(
      compile('<p>Typed</p>', { __instanceScript: 'export let legacy = 1;' })
    );

    expect(canvas.querySelector('p')?.textContent).toBe('Typed');
  });

  it('says the mistake of the markup against the instance script it is compiled with', () => {
    expect(() =>
      compile('<input bind:value />', { __instanceScript: 'const value = 75;' })
    ).toThrow(/constant/);
  });

  it('hands what drawing throws to onError when the args change', async () => {
    const render = compile("<p>{args.items.join(', ')}</p>", {});
    const canvas = await draw(render, { items: ['First'] });
    expect(onError).not.toHaveBeenCalled();

    await draw(render, {}, canvas);

    expect(onError.mock.lastCall?.[0]).toBeInstanceOf(TypeError);
  });
});

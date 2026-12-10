import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fn } from 'storybook/test';
import { flushSync } from 'svelte';

import type { Args, ArgsStoryFn, RenderContext, StoryContext } from 'storybook/internal/types';

import type { Component } from 'svelte';

import Button from './__test__/Button.svelte';
import Counter from './__test__/Counter.svelte';
import Disclosure from './__test__/Disclosure.svelte';
import Input from './__test__/Input.svelte';
import Layout from './__test__/Layout.svelte';
import List from './__test__/List.svelte';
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

  describe('an edit that changes only values', () => {
    // A story file hands out a namespace it imports as a new object each time.
    const scope = () => ({
      Counter,
      Parts: { Disclosure },
      Input,
      __instanceScript: 'let count = $state(0);',
    });
    const story = (
      label: string,
      title: string,
      max = 10
    ) => `<button id="story" onclick={(event: MouseEvent) => count++}>{count}</button>
<Counter />
<Parts.Disclosure title="${title}"><p>Inside</p></Parts.Disclosure>
<input id="typed" placeholder="${label}" />
<Input value="Given" />
<input id="slider" type="range" max={${max}} />
<div id="scroller" style="height: 10px; overflow: auto"><p style="height: 100px">${label}</p></div>`;

    it('keeps the state of the story and of its children, the focus and the scroll', async () => {
      const canvas = await draw(compile(story('Name', 'More'), scope()));
      document.body.append(canvas);
      const element = (selector: string) => canvas.querySelector<HTMLInputElement>(selector)!;
      element('#story').click();
      element('#story').click();
      canvas.querySelector<HTMLButtonElement>('button:not(#story):not(.toggle)')!.click();
      element('.toggle').click();
      element('#typed').value = 'Ada';
      element('input:not([id])').value = 'Changed by the child';
      element('input:not([id])').dispatchEvent(new Event('input'));
      element('#slider').value = '7';
      element('#scroller').scrollTop = 40;
      element('#typed').focus();
      flushSync();

      await draw(compile(story('Your name', 'Less', 20), scope()), {}, canvas);

      expect.soft(element('#story').textContent).toBe('2');
      expect.soft(canvas.querySelector('button:not(#story):not(.toggle)')?.textContent).toBe('1');
      expect.soft(element('.toggle').textContent).toBe('Less');
      expect.soft(canvas.querySelector('section')?.textContent).toBe('Inside');
      expect.soft(element('#typed').placeholder).toBe('Your name');
      expect.soft(element('#typed').value).toBe('Ada');
      expect.soft(element('input:not([id])').value).toBe('Changed by the child');
      expect.soft(element('#slider').max).toBe('20');
      expect.soft(element('#slider').value).toBe('7');
      expect.soft(element('#scroller').scrollTop).toBe(40);
      expect.soft(element('#scroller').textContent).toBe('Your name');
      expect.soft(document.activeElement).toBe(element('#typed'));
      expect.soft(onError).not.toHaveBeenCalled();
      canvas.remove();
    });

    it('keeps it all when only the spaces between attributes and tags change', async () => {
      const canvas = await draw(compile(story('Name', 'More'), scope()));
      canvas.querySelector<HTMLButtonElement>('#story')!.click();
      flushSync();

      const spaced = story('Name', 'More')
        .replace('<input id', '<input   id')
        .replace(/\n/g, '\n\n');
      await draw(compile(spaced, scope()), {}, canvas);

      expect(canvas.querySelector('#story')?.textContent).toBe('1');
    });

    it('keeps it all at each key that types an attribute of a component', async () => {
      const before = '<Parts.Disclosure><p>Inside</p></Parts.Disclosure>\n<Input value="Given" />';
      const canvas = await draw(compile(before, scope()));
      document.body.append(canvas);
      canvas.querySelector<HTMLButtonElement>('.toggle')!.click();
      const input = canvas.querySelector('input')!;
      input.value = 'Changed by the child';
      input.dispatchEvent(new Event('input'));
      input.focus();
      flushSync();

      const typed = ' title="Hi"';
      for (let length = 1; length <= typed.length; length++) {
        const code = before
          .replace('<Parts.Disclosure>', `<Parts.Disclosure${typed.slice(0, length)}>`)
          .replace('<Input value="Given"', `<Input value="Given"${typed.slice(0, length)}`);
        let render;
        try {
          render = compile(code, scope());
        } catch {
          // The story drawn last stands while the code does not compile.
          continue;
        }
        await draw(render, {}, canvas);
        expect.soft(canvas.querySelector('section')?.textContent, code).toBe('Inside');
        expect.soft(canvas.querySelector('input'), code).toBe(input);
      }

      expect(canvas.querySelector('.toggle')?.textContent).toBe('Hi');
      expect(input.value).toBe('Changed by the child');
      expect(document.activeElement).toBe(input);
      expect(onError).not.toHaveBeenCalled();
      canvas.remove();
    });

    it('draws an edit that changes more afresh', async () => {
      const canvas = await draw(compile(story('Name', 'More'), scope()));
      canvas.querySelector<HTMLButtonElement>('#story')!.click();
      flushSync();

      await draw(compile(`${story('Name', 'More')}\n<hr />`, scope()), {}, canvas);

      expect(canvas.querySelector('#story')?.textContent).toBe('0');
      expect(canvas.querySelector('hr')).not.toBeNull();
      expect(onError).not.toHaveBeenCalled();
    });

    it('gives each story its own values', async () => {
      const first = await draw(compile('<p title="One">First</p>', {}));
      const second = await draw(compile('<p title="Two">Second</p>', {}));

      await draw(compile('<p title="Three">Third</p>', {}), {}, first);

      expect(first.innerHTML).toContain('<p title="Three">Third</p>');
      expect(second.innerHTML).toContain('<p title="Two">Second</p>');
    });

    it('draws again after a value that threw', async () => {
      const list = (items: string) =>
        compile(`<List items={${items}} getLabel={(item) => item.toFixed(1)} />`, { List });
      const canvas = await draw(list('[1]'));

      await draw(list("['one']"), {}, canvas);
      expect(onError.mock.lastCall?.[0]).toBeInstanceOf(TypeError);

      await draw(list('[2]'), {}, canvas);
      expect(canvas.querySelector('li')?.textContent).toBe('2.0');
    });

    it('draws text, entities and attributes as the markup does', async () => {
      const markup = `<p class="a {args.b} c">  Hello   <b>you</b>
        there  </p><p>A &amp; B</p><pre>  kept  </pre><input disabled value={-1} data-bare />`;
      const canvas = await draw(compile(markup, {}), { b: 'b' });

      expect(canvas.innerHTML.replace(/<!---->/g, '')).toBe(
        '<p class="a b c">Hello <b>you</b> there</p><p>A &amp; B</p><pre>  kept  </pre><input disabled="" data-bare="">'
      );
      expect(canvas.querySelector('input')?.value).toBe('-1');
    });

    it('draws the value of an input as its default, after the range it is in', async () => {
      const canvas = await draw(compile('<input type="range" value="150" max="200" />', {}));
      const input = canvas.querySelector('input')!;

      expect([input.value, input.getAttribute('value')]).toEqual(['150', '150']);
    });

    it('says a mistake that Svelte finds only in a value', () => {
      expect(() => compile('<button onclick="alert(1)">Click</button>', {})).toThrow(SyntaxError);
      expect(() => compile('<svelte:boundary onerror="x">Text</svelte:boundary>', {})).toThrow(
        SyntaxError
      );
    });
  });
});

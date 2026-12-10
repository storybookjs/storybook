// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import React, { act, useState } from 'react';

import { Channel } from 'storybook/internal/channels';
import {
  HooksContext,
  addons,
  applyHooks,
  useState as useStorybookState,
} from 'storybook/internal/preview-api';
import type { ArgsStoryFn, RenderContext } from 'storybook/internal/types';

import { fn } from 'storybook/test';

import { applyDecorators } from './applyDecorators.ts';
import { renderFromCode } from './renderFromCode.tsx';
import { renderToCanvas } from './renderToCanvas.tsx';
import type { ReactRenderer, StoryContext } from './types.ts';

const Button = ({ label }: { label: string }) => <button>{label}</button>;
const Counter = () => {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount(count + 1)}>{count}</button>;
};
const Broken = (): never => {
  throw new Error('Broken cannot be drawn');
};
const scope = { Button, Counter, Broken, useState, useStorybookState };

const onError = vi.fn();
const showException = vi.fn();
const fileRender: ArgsStoryFn<ReactRenderer> = ({ label }) => <Button label={label} />;
const compile = async (code: string) =>
  renderFromCode(code, { scope, render: fileRender, onError });

let canvas: HTMLElement;
let hooks: HooksContext<ReactRenderer>;
let teardown: (() => Promise<void>) | undefined;
let drawnBy: ArgsStoryFn<ReactRenderer> | undefined;

// The story function as the preview makes it, which calls the render that draws the story.
const undecorated = (context: StoryContext) => context.originalStoryFn(context.args, context);
const storyFn = applyHooks<ReactRenderer>(applyDecorators)(undecorated, []);

// Draws the story as the preview does: by the render of its file or of typed code, in place.
const draw = async (render: ArgsStoryFn<ReactRenderer>, args = { label: 'Hello' }) => {
  if (drawnBy && drawnBy !== render) {
    hooks.forget(undecorated);
  }
  drawnBy = render;
  const storyContext = {
    id: 'button--story',
    viewMode: 'story',
    parameters: {},
    args,
    hooks,
    originalStoryFn: render,
  } as unknown as StoryContext;
  teardown = await renderToCanvas(
    {
      storyContext,
      unboundStoryFn: storyFn,
      showMain: () => {},
      showException,
      forceRemount: false,
      ...(render !== fileRender && { typedRender: { onError } }),
    } as unknown as RenderContext<ReactRenderer>,
    canvas
  );
  return canvas.innerHTML;
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  // React logs every error that a boundary catches.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  onError.mockClear();
  showException.mockClear();
  addons.setChannel(new Channel({}));
  hooks = new HooksContext();
  drawnBy = undefined;
  canvas = document.createElement('div');
});

afterEach(async () => {
  await teardown?.();
  teardown = undefined;
});

describe('renderFromCode', () => {
  it('draws typed JSX with the names the file of the story hands out', async () => {
    expect(await draw(await compile('<Button label="Typed" />'))).toBe('<button>Typed</button>');
  });

  it('strips TypeScript, and takes code that ends in a comment', async () => {
    const render = await compile('<Button label={"Typed" as string} /> // the label');

    expect(await draw(render)).toBe('<button>Typed</button>');
  });

  it('leaves `??` and `?.` to the browser', async () => {
    const render = await compile(`<Button label={Button?.missing ?? 'Fallback'} />`);
    expect(await draw(render)).toBe('<button>Fallback</button>');
  });

  it('takes a typed function as the render of the story, with its args', async () => {
    const render = await compile('(args) => <Button label={`${args.label}, typed`} />');

    expect(await draw(render)).toBe('<button>Hello, typed</button>');
    expect(await draw(render, { label: 'Bye' })).toBe('<button>Bye, typed</button>');
  });

  it('lets a typed function call the hooks of React and of Storybook', async () => {
    const render = await compile(`() => {
      const [fromReact] = useState('React');
      const [fromStorybook] = useStorybookState('Storybook');
      return <Button label={fromReact + ' and ' + fromStorybook} />;
    }`);

    expect(await draw(render)).toBe('<button>React and Storybook</button>');
    expect(onError).not.toHaveBeenCalled();
  });

  it.each([
    '<Button label=',
    '<div>\n  <Button label="a" /\n</div>',
    '<div>\n  <Button label="a" />',
  ])('says that %j does not compile', async (code) => {
    await expect(compile(code)).rejects.toThrow(expect.objectContaining({ name: 'SyntaxError' }));
  });

  it('names a spy that the code gives a prop after the prop, and keeps a name it was given', async () => {
    const clicked = fn();
    const named = fn().mockName('typed');
    await renderFromCode(`<div><button onClick={clicked} /><input onChange={named} /></div>`, {
      scope: { clicked, named },
      render: fileRender,
      onError,
    });

    expect([clicked.getMockName(), named.getMockName()]).toEqual(['onClick', 'typed']);
  });

  it('throws a SyntaxError of code that runs as an error of running it', async () => {
    const thrown = await compile(`<Button label={JSON.parse('{')} />`).catch((error) => error);
    expect(thrown).toBeInstanceOf(Error);
    expect(thrown).not.toBeInstanceOf(SyntaxError);
  });

  it('throws for code that names what the file does not hand out', async () => {
    await expect(compile('<Missing />')).rejects.toThrow('Missing is not defined');
  });

  it("draws the first edit in place of the file's render, and the file's render in place again", async () => {
    const file: ArgsStoryFn<ReactRenderer> = () => (
      <div>
        <Counter />
      </div>
    );
    await draw(file);
    await act(async () => canvas.querySelector('button')!.click());

    expect(await draw(await compile('<div><Counter /><Button label="typed" /></div>'))).toBe(
      '<div><button>1</button><button>typed</button></div>'
    );
    expect(await draw(file)).toBe('<div><button>1</button></div>');
  });

  it("keeps the state of the hooks a typed function calls as the file's render did", async () => {
    const file: ArgsStoryFn<ReactRenderer> = () => {
      const [count, setCount] = useState(0);
      return <button onClick={() => setCount(count + 1)}>{count}</button>;
    };
    await draw(file);
    await act(async () => canvas.querySelector('button')!.click());

    const html = await draw(
      await compile(`() => {
        const [count, setCount] = useState(0);
        return <button onClick={() => setCount(count + 1)}>{count}, typed</button>;
      }`)
    );

    expect(html).toBe('<button>1, typed</button>');
  });

  it("draws afresh a typed function that calls other hooks than the file's render", async () => {
    await draw(() => {
      const [count] = useState(5);
      return <button>{count}</button>;
    });

    expect(await draw(await compile('<Button label="no hooks" />'))).toBe(
      '<button>no hooks</button>'
    );
    expect(onError).not.toHaveBeenCalled();
    expect(showException).not.toHaveBeenCalled();
  });

  it('keeps the state of what stays the same between two edits', async () => {
    await draw(await compile('<div><Counter /><Button label="one" /></div>'));
    await act(async () => canvas.querySelector('button')!.click());

    const html = await draw(await compile('<div><Counter /><Button label="two" /></div>'));

    expect(html).toBe('<div><button>1</button><button>two</button></div>');
  });

  it('mounts a typed function afresh, so that it can call other hooks than the one before', async () => {
    await draw(await compile('() => <Button label="no hooks" />'));

    const html = await draw(
      await compile('() => { const [label] = useState("a hook"); return <Button label={label} /> }')
    );

    expect(html).toBe('<button>a hook</button>');
    expect(onError).not.toHaveBeenCalled();
  });

  it('reports code that throws when it is drawn, and shows what the edit before it drew', async () => {
    await draw(await compile('<Button label="drawn" />'));

    const html = await draw(await compile('<Broken />'));

    expect(html).toBe('<button>drawn</button>');
    expect(onError).toHaveBeenCalledWith(new Error('Broken cannot be drawn'));
  });

  it('reports what React throws for the typed JSX itself', async () => {
    await draw(await compile('<Button label="drawn" />'));

    const html = await draw(await compile('<Button.Missing />'));

    expect(html).toBe('<button>drawn</button>');
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('reports a typed function that throws for the args of a later draw, and shows what it drew', async () => {
    const render = await compile(
      '(args) => { if (args.label === "bad") throw new Error("bad args"); return <Button {...args} /> }'
    );
    await draw(render);

    const html = await draw(render, { label: 'bad' });

    expect(html).toBe('<button>Hello</button>');
    expect(onError).toHaveBeenCalledWith(new Error('bad args'));
  });

  it('shows nothing when the first code it draws throws', async () => {
    expect(await draw(await compile('<Broken />'))).toBe('');
    expect(onError).toHaveBeenCalledWith(new Error('Broken cannot be drawn'));
  });

  it('draws again once code that throws is replaced', async () => {
    await draw(await compile('<Broken />'));

    expect(await draw(await compile('<Button label="mended" />'))).toBe('<button>mended</button>');
  });
});

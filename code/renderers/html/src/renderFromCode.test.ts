/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from 'vitest';

import type { ArgsStoryFn, StoryContext } from 'storybook/internal/types';

import { renderFromCode } from './renderFromCode.ts';
import type { HtmlRenderer } from './types.ts';

type Render = ArgsStoryFn<HtmlRenderer>;

const onError = vi.fn();
const render: Render = () => {
  throw new Error('The render of the story file is not drawn');
};
const compile = (code: string, scope: Record<string, unknown> = {}) =>
  renderFromCode(code, { scope, render, onError }) as Render;
const context = (args: Record<string, unknown> = {}) =>
  ({ args, canvasElement: document.createElement('div') }) as unknown as StoryContext<HtmlRenderer>;

describe('renderFromCode', () => {
  it('draws html as the string it is, and refuses it while a quote is open', () => {
    expect(compile('<p>Typed</p>')({}, context())).toBe('<p>Typed</p>');
    expect(() => compile('<p>\n<b title="x>')).toThrow(
      expect.objectContaining({ name: 'SyntaxError', codeLine: 2 })
    );
  });

  it('runs typed JavaScript each time the story is drawn, with the names of its file and the args', () => {
    const createButton = ({ label }: { label: string }) => {
      const button = document.createElement('button');
      button.textContent = label;
      return button;
    };
    const story = compile("createButton({ label: 'Go' })", { createButton });
    const first = story({}, context()) as HTMLButtonElement;
    expect(first.textContent).toBe('Go');
    expect(story({}, context())).not.toBe(first);
    expect(compile('({ label }) => `<b>${label}</b>`')({ label: 'Hi' }, context())).toBe(
      '<b>Hi</b>'
    );
  });

  it('keeps what the canvas holds when the code returns nothing to draw', () => {
    const story = compile('42');
    const storyContext = context();
    storyContext.canvasElement.innerHTML = '<p>Before</p>';
    const kept = story({}, storyContext) as DocumentFragment;
    expect(onError).toHaveBeenCalledWith(expect.any(TypeError));
    expect(kept.textContent).toBe('Before');
  });
});

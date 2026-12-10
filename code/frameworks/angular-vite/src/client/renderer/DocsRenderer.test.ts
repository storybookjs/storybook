// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ArgsStoryFn, RenderContext, StoryContext } from 'storybook/internal/types';

import { Component, Input, ɵresetJitOptions } from '@angular/core';

import { renderToCanvas } from '../render.ts';
import { renderFromCode } from '../renderFromCode.ts';
import type { AngularRenderer } from '../types.ts';
import { DocsRenderer } from './DocsRenderer.ts';

@Component({ selector: 'sb-badge', template: '{{ label }}' })
class BadgeComponent {
  @Input() label = '';
}

const context = {} as StoryContext<AngularRenderer>;
const own: ArgsStoryFn<AngularRenderer> = (args) => ({
  props: args,
  template: '<sb-badge [label]="label" />',
  moduleMetadata: { imports: [BadgeComponent] },
});
const typed = (code: string) =>
  renderFromCode(code, {
    scope: {},
    render: own,
    onError: vi.fn(),
  }) as ArgsStoryFn<AngularRenderer>;

const draw = (canvas: HTMLElement, render: ArgsStoryFn<AngularRenderer>, label = '') =>
  renderToCanvas(
    {
      storyFn: () => render({ label }, context),
      showMain: () => {},
      forceRemount: false,
      storyContext: { component: BadgeComponent, id: 'docs-story', originalStoryFn: render },
    } as unknown as RenderContext<AngularRenderer>,
    canvas
  );

let one: HTMLElement;
let two: HTMLElement;
beforeEach(() => {
  // The same story twice on one docs page, in canvases with the same id.
  document.body.innerHTML =
    '<div id="storybook-docs"><div id="story--docs-story-inner"></div><div id="story--docs-story-inner"></div></div>';
  [one, two] = [...document.querySelectorAll<HTMLElement>('#storybook-docs > div')];
  vi.stubGlobal('STORYBOOK_ANGULAR_OPTIONS', { zoneless: false });
});

afterEach(async () => {
  await DocsRenderer.resetApplications();
  ɵresetJitOptions();
});

describe('DocsRenderer', () => {
  it('draws a story whose code nobody typed in afresh on every change', async () => {
    await draw(one, own, 'one');
    const drawn = one.querySelector('sb-badge');
    await draw(one, own, 'two');

    expect(one.textContent).toBe('two');
    expect(one.querySelector('sb-badge')).not.toBe(drawn);
  });

  it('draws an edit of a value of typed code into the running app', async () => {
    await draw(one, typed('<sb-badge label="one" />'));
    const drawn = one.querySelector('sb-badge');
    await draw(one, typed('<sb-badge label="two" />'));

    expect(one.textContent).toBe('two');
    expect(one.querySelector('sb-badge')).toBe(drawn);
  });

  it('keeps the props of each canvas apart, also of canvases with the same id', async () => {
    await draw(one, typed('<sb-badge label="one" />'));
    await draw(two, typed('<sb-badge label="two" />'));
    const drawn = [one.querySelector('sb-badge'), two.querySelector('sb-badge')];
    await draw(one, typed('<sb-badge label="first" />'));

    expect([one.textContent, two.textContent]).toEqual(['first', 'two']);
    expect([one.querySelector('sb-badge'), two.querySelector('sb-badge')]).toEqual(drawn);
  });

  it('draws typed code afresh once the docs page destroyed its app', async () => {
    await draw(one, typed('<sb-badge label="one" />'));
    // What a docs page does when it is drawn again.
    await DocsRenderer.resetApplications();
    await draw(one, typed('<sb-badge label="two" />'));

    expect(one.textContent).toBe('two');
  });
});

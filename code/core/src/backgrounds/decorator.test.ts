// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { StoryContext } from 'storybook/internal/types';

vi.mock('storybook/preview-api', () => ({
  useEffect: (cb: () => void) => {
    cb();
  },
}));

import { withBackgroundAndGrid } from './decorator.ts';

const storyId = 'example-button--primary';
const backgroundStyleId = `addon-backgrounds-docs-${storyId}`;
const gridStyleId = `addon-backgrounds-grid-docs-${storyId}`;

const runDecorator = (context: Partial<StoryContext> = {}) =>
  withBackgroundAndGrid(() => 'story', {
    id: storyId,
    viewMode: 'docs',
    globals: { backgrounds: { value: 'dark' } },
    parameters: {},
    ...context,
  } as StoryContext);

const getInjectedSelector = (styleId: string) =>
  document.getElementById(styleId)?.innerHTML.trim().split('{')[0].trim();

describe('withBackgroundAndGrid', () => {
  afterEach(() => {
    document.querySelectorAll('[id^="addon-backgrounds"]').forEach((style) => style.remove());
    document.body.innerHTML = '';
  });

  it('keeps targeting autodocs canvases wrapped by the story anchor', () => {
    document.body.innerHTML = `
      <div id="anchor--${storyId}" class="sb-anchor">
        <div class="sbdocs-preview">
          <div class="docs-story" id="autodocs-canvas"></div>
        </div>
      </div>
    `;

    runDecorator();

    expect(document.querySelector(getInjectedSelector(backgroundStyleId) ?? '')?.id).toBe(
      'autodocs-canvas'
    );
  });

  it('keeps targeting autodocs primary canvases wrapped by the primary anchor', () => {
    document.body.innerHTML = `
      <div id="anchor--primary--${storyId}" class="sb-anchor">
        <div class="sbdocs-preview">
          <div class="docs-story" id="primary-canvas"></div>
        </div>
      </div>
    `;

    runDecorator();

    expect(document.querySelector(getInjectedSelector(backgroundStyleId) ?? '')?.id).toBe(
      'primary-canvas'
    );
  });

  it('targets MDX Canvas stories whose Meta anchor is empty', () => {
    document.body.innerHTML = `
      <div id="anchor--${storyId}" class="sb-anchor"></div>
      <div class="sbdocs-preview">
        <div class="docs-story" id="mdx-canvas">
          <div id="story--${storyId}" class="sb-story"></div>
        </div>
      </div>
    `;

    runDecorator();

    expect(document.querySelector(getInjectedSelector(backgroundStyleId) ?? '')?.id).toBe(
      'mdx-canvas'
    );
  });

  it('targets MDX Canvas stories that have no anchor', () => {
    const secondaryId = 'example-button--secondary';
    document.body.innerHTML = `
      <div class="sbdocs-preview">
        <div class="docs-story" id="unanchored-canvas">
          <div id="story--${secondaryId}" class="sb-story"></div>
        </div>
      </div>
    `;

    runDecorator({ id: secondaryId });

    expect(
      document.querySelector(getInjectedSelector(`addon-backgrounds-docs-${secondaryId}`) ?? '')?.id
    ).toBe('unanchored-canvas');
  });

  it('targets iframed MDX Canvas stories', () => {
    document.body.innerHTML = `
      <div class="sbdocs-preview">
        <div class="docs-story" id="iframe-canvas">
          <div id="story--${storyId}" class="sb-story">
            <iframe id="iframe--${storyId}" title="Primary"></iframe>
          </div>
        </div>
      </div>
    `;

    runDecorator();

    expect(document.querySelector(getInjectedSelector(backgroundStyleId) ?? '')?.id).toBe(
      'iframe-canvas'
    );
  });

  it('does not target a different story canvas on the same docs page', () => {
    document.body.innerHTML = `
      <div class="sbdocs-preview">
        <div class="docs-story" id="other-canvas">
          <div id="story--example-button--secondary" class="sb-story"></div>
        </div>
      </div>
    `;

    runDecorator();

    expect(document.querySelector(getInjectedSelector(backgroundStyleId) ?? '')).toBeNull();
  });

  it('uses the same docs selector for the grid', () => {
    document.body.innerHTML = `
      <div class="sbdocs-preview">
        <div class="docs-story" id="mdx-canvas">
          <div id="story--${storyId}" class="sb-story"></div>
        </div>
      </div>
    `;

    runDecorator({ globals: { backgrounds: { value: 'dark', grid: true } } });

    expect(document.querySelector(getInjectedSelector(gridStyleId) ?? '')?.id).toBe('mdx-canvas');
  });

  it('still targets the story canvas in story view', () => {
    document.body.innerHTML = `<div class="sb-show-main" id="story-canvas"></div>`;

    runDecorator({ viewMode: 'story' });

    expect(document.querySelector(getInjectedSelector('addon-backgrounds-color') ?? '')?.id).toBe(
      'story-canvas'
    );
  });
});

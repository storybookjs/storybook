// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { StoryContext } from 'storybook/internal/types';

vi.mock('storybook/preview-api', () => ({
  useEffect: (cb: () => void) => {
    cb();
  },
}));

import { withBackgroundAndGrid } from './decorator.ts';

const STORY_ID = 'example-button--primary';
const BACKGROUND_STYLE_ID = `addon-backgrounds-docs-${STORY_ID}`;
const GRID_STYLE_ID = `addon-backgrounds-grid-docs-${STORY_ID}`;

const docsSelector = (storyId: string) =>
  `#anchor--${storyId} .docs-story, #anchor--primary--${storyId} .docs-story, .docs-story:has(#story--${storyId}), .docs-story:has(#story--${storyId}--primary)`;

const runDecorator = (context: Partial<StoryContext>) =>
  withBackgroundAndGrid(() => 'story', {
    id: STORY_ID,
    viewMode: 'docs',
    globals: { backgrounds: { value: 'dark' } },
    parameters: {},
    ...context,
  } as StoryContext);

describe('withBackgroundAndGrid', () => {
  beforeEach(() => {
    document.querySelectorAll('[id^="addon-backgrounds"]').forEach((style) => style.remove());
    document.body.innerHTML = '';
  });
  afterEach(() => {
    document.querySelectorAll('[id^="addon-backgrounds"]').forEach((style) => style.remove());
    document.body.innerHTML = '';
  });

  it('applies the docs background to an autodocs canvas', () => {
    document.body.innerHTML = `
      <div id="anchor--${STORY_ID}">
        <div class="docs-story" id="autodocs-canvas"></div>
      </div>
    `;

    runDecorator({});

    expect(document.getElementById(BACKGROUND_STYLE_ID)?.innerHTML).toContain(
      docsSelector(STORY_ID)
    );
    expect(document.querySelector(docsSelector(STORY_ID))?.id).toBe('autodocs-canvas');
  });

  it('applies the docs background to a primary autodocs canvas', () => {
    document.body.innerHTML = `
      <div id="anchor--primary--${STORY_ID}">
        <div class="docs-story" id="primary-canvas"></div>
      </div>
    `;

    runDecorator({});

    expect(document.getElementById(BACKGROUND_STYLE_ID)?.innerHTML).toContain(
      docsSelector(STORY_ID)
    );
    expect(document.querySelector(docsSelector(STORY_ID))?.id).toBe('primary-canvas');
  });

  it('applies the docs background to an MDX Canvas whose Meta anchor is empty', () => {
    document.body.innerHTML = `
      <div id="anchor--${STORY_ID}"></div>
      <div class="docs-story" id="mdx-canvas">
        <div id="story--${STORY_ID}"></div>
      </div>
    `;

    runDecorator({});

    expect(document.getElementById(BACKGROUND_STYLE_ID)?.innerHTML).toContain(
      docsSelector(STORY_ID)
    );
    expect(document.querySelector(docsSelector(STORY_ID))?.id).toBe('mdx-canvas');
  });

  it('applies the docs background to an unanchored MDX Canvas', () => {
    const secondaryId = 'example-button--secondary';
    document.body.innerHTML = `
      <div class="docs-story" id="unanchored-canvas">
        <div id="story--${secondaryId}"></div>
      </div>
    `;

    runDecorator({ id: secondaryId });

    expect(document.getElementById(`addon-backgrounds-docs-${secondaryId}`)?.innerHTML).toContain(
      docsSelector(secondaryId)
    );
    expect(document.querySelector(docsSelector(secondaryId))?.id).toBe('unanchored-canvas');
  });

  it('applies the docs background to an iframed MDX Canvas', () => {
    document.body.innerHTML = `
      <div class="docs-story" id="iframe-canvas">
        <div id="story--${STORY_ID}">
          <iframe id="iframe--${STORY_ID}" title="Primary"></iframe>
        </div>
      </div>
    `;

    runDecorator({});

    expect(document.getElementById(BACKGROUND_STYLE_ID)?.innerHTML).toContain(
      docsSelector(STORY_ID)
    );
    expect(document.querySelector(docsSelector(STORY_ID))?.id).toBe('iframe-canvas');
  });

  it('does not apply the docs background to a different story canvas', () => {
    document.body.innerHTML = `
      <div class="docs-story" id="matching-canvas">
        <div id="story--${STORY_ID}"></div>
      </div>
      <div class="docs-story" id="other-canvas">
        <div id="story--example-button--secondary"></div>
      </div>
    `;

    runDecorator({});

    const matchingCanvas = document.getElementById('matching-canvas');
    const otherCanvas = document.getElementById('other-canvas');

    expect(document.getElementById(BACKGROUND_STYLE_ID)?.innerHTML).toContain(
      docsSelector(STORY_ID)
    );
    expect(matchingCanvas).not.toBeNull();
    expect(otherCanvas).not.toBeNull();
    expect(matchingCanvas && getComputedStyle(matchingCanvas).backgroundColor).toBe('#333');
    expect(otherCanvas && getComputedStyle(otherCanvas).backgroundColor).not.toBe('#333');
  });

  it('applies the docs grid with the same canvas selector', () => {
    document.body.innerHTML = `
      <div class="docs-story" id="mdx-canvas">
        <div id="story--${STORY_ID}"></div>
      </div>
    `;

    runDecorator({ globals: { backgrounds: { value: 'dark', grid: true } } });

    expect(document.getElementById(GRID_STYLE_ID)?.innerHTML).toContain(docsSelector(STORY_ID));
    expect(document.querySelector(docsSelector(STORY_ID))?.id).toBe('mdx-canvas');
  });

  it('applies the story background to .sb-show-main in story view', () => {
    document.body.innerHTML = '<div class="sb-show-main" id="story-canvas"></div>';

    runDecorator({ viewMode: 'story' });

    expect(document.getElementById('addon-backgrounds-color')?.innerHTML).toContain(
      '.sb-show-main'
    );
    expect(document.querySelector('.sb-show-main')?.id).toBe('story-canvas');
  });
});

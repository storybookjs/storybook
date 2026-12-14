// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Renderer, StoryContext } from 'storybook/internal/types';

import {
  HooksContext,
  applyHooks,
  defaultDecorateStory,
} from 'storybook/internal/preview-api/portable';

import outlineCSS from './outlineCSS.ts';
import { withOutline } from './withOutline.ts';

vi.mock('./outlineCSS.ts', { spy: true });

const OUTLINE_STYLE_ID = 'addon-outline';

const story = applyHooks<Renderer>(defaultDecorateStory)(() => 'story', [withOutline]);
let hooks: HooksContext<Renderer>;

const render = (context: Partial<StoryContext>) => {
  story({ viewMode: 'story', id: 'test--story', hooks, ...context } as StoryContext);
  hooks.triggerEffects();
};

describe('withOutline', () => {
  beforeEach(() => {
    hooks = new HooksContext();
  });
  afterEach(() => {
    hooks.clean();
  });

  it('applies outline styles when the outline global is enabled', () => {
    render({ globals: { outline: true }, parameters: {} });
    expect(document.getElementById(OUTLINE_STYLE_ID)).not.toBeNull();
  });

  it('keeps the style element when the story renders again', () => {
    render({ globals: { outline: true }, parameters: {} });
    const style = document.getElementById(OUTLINE_STYLE_ID);

    render({ globals: { outline: true }, parameters: {} });
    expect(document.getElementById(OUTLINE_STYLE_ID)).toBe(style);
  });

  it('removes the outline styles when the outline global is turned off', () => {
    render({ globals: { outline: true }, parameters: {} });
    render({ globals: { outline: false }, parameters: {} });
    expect(document.getElementById(OUTLINE_STYLE_ID)).toBeNull();
  });

  it('builds the stylesheet only when the outline is on', () => {
    render({ globals: {}, parameters: {} });
    expect(outlineCSS).not.toHaveBeenCalled();

    render({ globals: { outline: true }, parameters: {} });
    expect(outlineCSS).toHaveBeenCalledOnce();
  });

  it('does not apply outline styles when disabled via parameters, even if the global is on', () => {
    render({
      globals: { outline: true },
      parameters: { outline: { disable: true } },
    });
    expect(document.getElementById(OUTLINE_STYLE_ID)).toBeNull();
  });
});

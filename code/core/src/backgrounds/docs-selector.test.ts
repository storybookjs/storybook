// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';

import { getDocsCanvasSelector } from './docs-selector.ts';

const storyId = 'example-button--primary';

describe('getDocsCanvasSelector', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('matches autodocs canvases wrapped by the story anchor', () => {
    document.body.innerHTML = `
      <div id="anchor--${storyId}" class="sb-anchor">
        <div class="sbdocs-preview">
          <div class="docs-story" id="autodocs-canvas"></div>
        </div>
      </div>
    `;

    expect(document.querySelector(getDocsCanvasSelector(storyId))?.id).toBe('autodocs-canvas');
  });

  it('matches autodocs primary canvases wrapped by the primary anchor', () => {
    document.body.innerHTML = `
      <div id="anchor--primary--${storyId}" class="sb-anchor">
        <div class="sbdocs-preview">
          <div class="docs-story" id="primary-canvas"></div>
        </div>
      </div>
    `;

    expect(document.querySelector(getDocsCanvasSelector(storyId))?.id).toBe('primary-canvas');
  });

  it('matches MDX Canvas stories whose Meta anchor is empty', () => {
    document.body.innerHTML = `
      <div id="anchor--${storyId}" class="sb-anchor"></div>
      <div class="sbdocs-preview">
        <div class="docs-story" id="mdx-canvas">
          <div id="story--${storyId}" class="sb-story"></div>
        </div>
      </div>
    `;

    expect(document.querySelector(getDocsCanvasSelector(storyId))?.id).toBe('mdx-canvas');
  });

  it('matches MDX Canvas stories that have no anchor', () => {
    document.body.innerHTML = `
      <div class="sbdocs-preview">
        <div class="docs-story" id="unanchored-canvas">
          <div id="story--example-button--secondary" class="sb-story"></div>
        </div>
      </div>
    `;

    expect(document.querySelector(getDocsCanvasSelector('example-button--secondary'))?.id).toBe(
      'unanchored-canvas'
    );
  });

  it('matches iframed MDX Canvas stories', () => {
    document.body.innerHTML = `
      <div class="sbdocs-preview">
        <div class="docs-story" id="iframe-canvas">
          <div id="story--${storyId}" class="sb-story">
            <iframe id="iframe--${storyId}" title="Primary"></iframe>
          </div>
        </div>
      </div>
    `;

    expect(document.querySelector(getDocsCanvasSelector(storyId))?.id).toBe('iframe-canvas');
  });

  it('does not match a different story canvas on the same docs page', () => {
    document.body.innerHTML = `
      <div class="sbdocs-preview">
        <div class="docs-story" id="other-canvas">
          <div id="story--example-button--secondary" class="sb-story"></div>
        </div>
      </div>
    `;

    expect(document.querySelector(getDocsCanvasSelector(storyId))).toBeNull();
  });
});

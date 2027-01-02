// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type StoryStylesProvider, StylesheetManager } from './StylesheetManager.ts';

function appendStyle(attrs: Record<string, string>, cssText = ''): HTMLStyleElement {
  const el = document.createElement('style');
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, value);
  }
  el.textContent = cssText;
  document.head.appendChild(el);
  return el;
}

function appendLink(href: string, media?: string): HTMLLinkElement {
  const el = document.createElement('link');
  el.setAttribute('rel', 'stylesheet');
  el.setAttribute('href', href);
  if (media) {
    el.setAttribute('media', media);
  }
  document.head.appendChild(el);
  return el;
}

function isStyleActive(el: HTMLElement): boolean {
  return (
    el.getAttribute('media') !== 'not all' &&
    el.getAttribute('data-sb-style-disabled') !== 'true' &&
    !(el as HTMLStyleElement).disabled
  );
}

describe('StylesheetManager', () => {
  let manager: StylesheetManager;
  let styleMap: Record<string, string[]>;

  beforeEach(() => {
    document.head.innerHTML = '';
    styleMap = {
      './Story1.stories.ts': ['/src/shared.css', '/src/foo.less'],
      './Story2.stories.ts': ['/src/shared.css', '/src/bar.less'],
      './Story3.stories.ts': ['/src/baz.css'],
    };

    const provider: StoryStylesProvider = {
      getStylesForImportPath: (importPath) => styleMap[importPath] ?? [],
    };
    vi.stubGlobal('FEATURES', { isolateStoryStyles: true });
    vi.stubGlobal('__STORYBOOK_STORY_STYLES__', provider);
    manager = new StylesheetManager();
  });

  afterEach(() => {
    manager.dispose();
  });

  it('keeps baseline global styles and CSS-in-JS styles active while isolating story styles', async () => {
    const globalStyle = appendStyle({ 'data-vite-dev-id': '/src/global.css' });
    const emotionStyle = appendStyle({ 'data-emotion': 'css' });
    manager.captureBaseline();

    const sharedStyle = appendStyle({ 'data-vite-dev-id': '/src/shared.css' });
    const fooStyle = appendStyle({ 'data-vite-dev-id': '/src/foo.less' });
    await manager.setActiveImportPaths(['./Story1.stories.ts']);

    expect(isStyleActive(globalStyle)).toBe(true);
    expect(isStyleActive(emotionStyle)).toBe(true);
    expect(isStyleActive(sharedStyle)).toBe(true);
    expect(isStyleActive(fooStyle)).toBe(true);

    const barStyle = appendStyle({ 'data-vite-dev-id': '/src/bar.less' });
    await manager.setActiveImportPaths(['./Story2.stories.ts']);

    expect(isStyleActive(globalStyle)).toBe(true);
    expect(isStyleActive(emotionStyle)).toBe(true);
    expect(isStyleActive(sharedStyle)).toBe(true);
    expect(isStyleActive(fooStyle)).toBe(false);
    expect(isStyleActive(barStyle)).toBe(true);

    await manager.setActiveImportPaths(['./Story1.stories.ts']);

    expect(isStyleActive(sharedStyle)).toBe(true);
    expect(isStyleActive(fooStyle)).toBe(true);
    expect(isStyleActive(barStyle)).toBe(false);
  });

  it('keeps preloaded story styles disabled until that story becomes active', async () => {
    manager.captureBaseline();

    const fooStyle = appendStyle({ 'data-vite-dev-id': '/src/foo.less' });
    await manager.setActiveImportPaths(['./Story1.stories.ts']);
    expect(isStyleActive(fooStyle)).toBe(true);

    const barStyle = appendStyle({ 'data-vite-dev-id': '/src/bar.less' });
    await manager.syncImportPaths(['./Story2.stories.ts']);

    expect(isStyleActive(fooStyle)).toBe(true);
    expect(isStyleActive(barStyle)).toBe(false);

    await manager.setActiveImportPaths(['./Story2.stories.ts']);
    expect(isStyleActive(fooStyle)).toBe(false);
    expect(isStyleActive(barStyle)).toBe(true);
  });

  it('restores original media attributes on link stylesheets when re-enabled', async () => {
    const provider: StoryStylesProvider = {
      getStylesForImportPath: (importPath) =>
        importPath === './Story1.stories.ts' ? ['data:text/css,a{}'] : ['data:text/css,b{}'],
      getElementStyleId: (el) => el.getAttribute('href'),
    };
    vi.stubGlobal('__STORYBOOK_STORY_STYLES__', provider);
    manager = new StylesheetManager();
    manager.captureBaseline();

    const link1 = appendLink('data:text/css,a{}', 'screen');
    const link2 = appendLink('data:text/css,b{}');
    await manager.setActiveImportPaths(['./Story1.stories.ts']);
    await manager.syncImportPaths(['./Story2.stories.ts']);

    expect(isStyleActive(link1)).toBe(true);
    expect(link1.getAttribute('media')).toBe('screen');
    expect(isStyleActive(link2)).toBe(false);
    expect(link2.getAttribute('media')).toBe('not all');

    await manager.setActiveImportPaths(['./Story2.stories.ts']);
    expect(isStyleActive(link1)).toBe(false);
    expect(link1.getAttribute('media')).toBe('not all');
    expect(isStyleActive(link2)).toBe(true);
    expect(link2.hasAttribute('media')).toBe(false);

    await manager.setActiveImportPaths(['./Story1.stories.ts']);
    expect(isStyleActive(link1)).toBe(true);
    expect(link1.getAttribute('media')).toBe('screen');
  });

  it('supports multiple active importPaths simultaneously for docs mode', async () => {
    manager.captureBaseline();
    const fooStyle = appendStyle({ 'data-vite-dev-id': '/src/foo.less' });
    const barStyle = appendStyle({ 'data-vite-dev-id': '/src/bar.less' });
    const bazStyle = appendStyle({ 'data-vite-dev-id': '/src/baz.css' });

    await manager.setActiveImportPaths(['./Story1.stories.ts', './Story2.stories.ts']);
    await manager.syncImportPaths(['./Story3.stories.ts']);

    expect(isStyleActive(fooStyle)).toBe(true);
    expect(isStyleActive(barStyle)).toBe(true);
    expect(isStyleActive(bazStyle)).toBe(false);
  });

  it('does nothing when FEATURES.isolateStoryStyles is false', async () => {
    vi.stubGlobal('FEATURES', { isolateStoryStyles: false });
    manager.captureBaseline();

    const fooStyle = appendStyle({ 'data-vite-dev-id': '/src/foo.less' });
    const barStyle = appendStyle({ 'data-vite-dev-id': '/src/bar.less' });
    await manager.setActiveImportPaths(['./Story1.stories.ts']);
    await manager.setActiveImportPaths(['./Story2.stories.ts']);

    expect(manager.isEnabled()).toBe(false);
    expect(isStyleActive(fooStyle)).toBe(true);
    expect(isStyleActive(barStyle)).toBe(true);
  });

  it('disables newly inserted inactive stylesheets via MutationObserver', async () => {
    manager.captureBaseline();

    await manager.setActiveImportPaths(['./Story2.stories.ts']);
    await manager.syncImportPaths(['./Story1.stories.ts']);

    const lateFoo = appendStyle({ 'data-vite-dev-id': '/src/foo.less' });
    await vi.waitFor(() => {
      expect(isStyleActive(lateFoo)).toBe(false);
    });
  });

  it('ignores stale async lookups when active selection changes mid-flight', async () => {
    let resolveStory1!: (styles: string[]) => void;
    const provider: StoryStylesProvider = {
      getStylesForImportPath: (importPath) => {
        if (importPath === './Story1.stories.ts') {
          return new Promise<string[]>((resolve) => {
            resolveStory1 = resolve;
          });
        }
        return ['/src/bar.less'];
      },
    };
    vi.stubGlobal('__STORYBOOK_STORY_STYLES__', provider);
    manager = new StylesheetManager();
    manager.captureBaseline();

    const fooStyle = appendStyle({ 'data-vite-dev-id': '/src/foo.less' });
    const barStyle = appendStyle({ 'data-vite-dev-id': '/src/bar.less' });

    const pendingStory1 = manager.setActiveImportPaths(['./Story1.stories.ts']);
    await manager.setActiveImportPaths(['./Story2.stories.ts']);
    resolveStory1(['/src/foo.less']);
    await pendingStory1;

    expect(isStyleActive(barStyle)).toBe(true);
    expect(isStyleActive(fooStyle)).toBe(false);
  });
});

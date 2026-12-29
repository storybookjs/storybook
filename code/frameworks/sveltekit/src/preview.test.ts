// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { Channel } from 'storybook/internal/channels';
import { STORY_RENDER_PHASE_CHANGED } from 'storybook/internal/core-events';

import { addons } from 'storybook/preview-api';

import { navigating, page, updated } from '@storybook/sveltekit/internal/mocks/app/state.svelte.js';
import { goto, link, setAfterNavigate } from '@storybook/sveltekit/navigation.mock';
import { formAction } from '@storybook/sveltekit/forms.mock';

import {
  SvelteKitMockParametersRemovedError,
  SvelteKitMocksSharedOnDocsPageError,
} from './errors.ts';
import { decorators as svelteKitDecorators, beforeEach as svelteKitBeforeEach } from './preview.ts';

// The cleanups of the stories that are set up and not yet torn down
const storyCleanups: Array<() => void> = [];

const channel = new Channel({});
addons.setChannel(channel);

const runStoryBeforeEach = (context: {
  id?: string;
  parameters?: Record<string, unknown>;
  canvasElement?: HTMLElement | null;
  viewMode?: string;
  abortSignal?: AbortSignal;
}) => {
  const result = (svelteKitBeforeEach as (context: unknown) => unknown)({
    id: 'story--default',
    parameters: {},
    canvasElement: document.body,
    viewMode: 'story',
    ...context,
  });
  const cleanup = typeof result === 'function' ? (result as () => void) : () => {};
  storyCleanups.push(cleanup);
  return cleanup;
};

const runBeforeEach = (parameters: Record<string, unknown> = {}) =>
  runStoryBeforeEach({ parameters });

const mountStory = (
  context: {
    canvasElement?: HTMLElement | null;
    viewMode?: string;
    abortSignal?: AbortSignal;
  } = {}
) => {
  const [decorator] = svelteKitDecorators as Array<
    (story: () => unknown, context: unknown) => unknown
  >;
  decorator(() => ({}), { canvasElement: document.body, viewMode: 'story', ...context });
};

afterEach(() => {
  storyCleanups.splice(0).forEach((cleanup) => cleanup());
  document.body.innerHTML = '';
  link.mockClear();
});

describe('parameters.sveltekit_experimental', () => {
  it('throws an error that names the keys a story still sets', () => {
    const run = () =>
      runBeforeEach({
        sveltekit_experimental: {
          state: { page: { data: {} }, updated: { current: true } },
          navigation: { goto: () => {}, afterNavigate: { type: 'link' } },
          hrefs: { '/a': () => {}, '^/b': { callback: () => {}, asRegex: true } },
          forms: { enhance: () => {} },
        },
      });

    expect(run).toThrowError(SvelteKitMockParametersRemovedError);
    expect(run).toThrowError(
      '`state.page`, `state.updated`, `navigation.goto`, `navigation.afterNavigate`, `hrefs`, `forms.enhance`'
    );
    expect(run).toThrowError('MIGRATION.md#sveltekit-sveltekit_experimental-parameters-removed');
    expect(run).toThrowError(
      'storybook.js.org/docs/get-started/frameworks/sveltekit?ref=error#mocking-modules'
    );
  });

  it('throws for an empty object too', () => {
    expect(() => runBeforeEach({ sveltekit_experimental: {} })).toThrowError(
      /this story still sets it: `sveltekit_experimental`/
    );
  });

  it('does not throw without the parameter', () => {
    expect(() => runBeforeEach({ layout: 'centered' })).not.toThrow();
  });
});

describe('$app/state', () => {
  it('resets page, navigating and updated before every story', () => {
    page.data = { user: 'Ada' };
    page.status = 404;
    page.url = new URL('https://svelte.dev/docs');
    navigating.type = 'link';
    updated.current = true;

    runBeforeEach();

    expect(page.data).toEqual({});
    expect(page.status).toBe(-1);
    expect(page.url.href).toBe(new URL(location.origin).href);
    expect(navigating.type).toBeNull();
    expect(updated.current).toBe(false);
  });

  it('gives every story its own default objects', () => {
    runBeforeEach();
    page.data.user = 'Ada';

    runBeforeEach();

    expect(page.data).toEqual({});
  });

  describe('when a story renders again', () => {
    it('keeps the state while the component stays mounted', () => {
      runBeforeEach();
      page.data = { user: 'Ada' };
      navigating.type = 'link';
      updated.current = true;
      mountStory();

      runBeforeEach();

      expect(page.data).toEqual({ user: 'Ada' });
      expect(navigating.type).toBe('link');
      expect(updated.current).toBe(true);
    });

    it('keeps the state after a re-render that failed in its setup', () => {
      runBeforeEach();
      page.data = { user: 'Ada' };
      mountStory();
      // A later `beforeEach` throws, so core doesn't render the mounted component again
      runBeforeEach();

      runBeforeEach();

      expect(page.data).toEqual({ user: 'Ada' });
    });

    it('resets the state after a teardown, for a remount or the next story in the canvas', () => {
      const cleanup = runBeforeEach();
      page.data = { user: 'Ada' };
      mountStory();
      cleanup();

      runBeforeEach();

      expect(page.data).toEqual({});
    });

    it('resets the state after a story that mounts after its teardown', () => {
      const abortController = new AbortController();
      const cleanup = runStoryBeforeEach({ abortSignal: abortController.signal });
      page.data = { user: 'Ada' };
      // The user leaves the story while its play function runs, before it calls `mount`
      abortController.abort();
      cleanup();
      mountStory({ abortSignal: abortController.signal });

      runBeforeEach();

      expect(page.data).toEqual({});
    });

    it('resets the state after a hot update that failed in its setup', () => {
      const previous = new AbortController();
      const next = new AbortController();
      const cleanup = runStoryBeforeEach({ abortSignal: previous.signal });
      mountStory({ abortSignal: previous.signal });
      previous.abort();
      cleanup();
      runStoryBeforeEach({ abortSignal: next.signal });
      page.data = { user: 'Ada' };
      // Core keeps the previous component on the page. If its story function reads `page`, such as in
      // a decorator, the new mocks run it again
      mountStory({ abortSignal: previous.signal });
      next.abort();

      runBeforeEach();

      expect(page.data).toEqual({});
    });

    it('resets the state without a canvas, as in the load() of a portable story', () => {
      runStoryBeforeEach({ canvasElement: null });
      page.data = { user: 'Ada' };
      mountStory({ canvasElement: null });

      runStoryBeforeEach({ canvasElement: null });

      expect(page.data).toEqual({});
    });
  });
});

describe('link clicks', () => {
  const clickLink = (html: string) => {
    document.body.innerHTML = html;
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true });
    document.querySelector('[data-click]')!.dispatchEvent(event);
    return event;
  };

  it.each([
    ['a reload link', '<a data-click href="/reload" data-sveltekit-reload>Reload</a>', '/reload'],
    ['a target of _self', '<a data-click href="/self" target="_self">Self</a>', '/self'],
    ['a target of _top', '<a data-click href="/top" target="_top">Top</a>', '/top'],
    ['a target of _parent', '<a data-click href="/up" target="_PARENT">Up</a>', '/up'],
    ['an element in a link', '<a href="/nested"><span data-click>Nested</span></a>', '/nested'],
    ['an SVG link', '<svg><a href="/svg"><rect data-click /></a></svg>', '/svg'],
  ])('sends %s to the link spy instead of navigating', (_, html, href) => {
    runBeforeEach();

    const event = clickLink(html);

    expect(event.defaultPrevented).toBe(true);
    expect(link).toHaveBeenCalledWith(href, event);
  });

  it.each([
    ['a download', '<a data-click href="/file.pdf" download>Download</a>'],
    ['a named window', '<a data-click href="about:blank" target="help">Help</a>'],
    ['an anchor without href', '<a data-click>No href</a>'],
    ['an element outside a link', '<button data-click>Button</button>'],
  ])('leaves %s to the browser', (_, html) => {
    runBeforeEach();

    const event = clickLink(html);

    expect(event.defaultPrevented).toBe(false);
    expect(link).not.toHaveBeenCalled();
  });

  it.each([['ctrlKey'], ['metaKey'], ['shiftKey'], ['altKey'], ['button']])(
    'leaves a click with %s to the browser',
    (key) => {
      runBeforeEach();
      document.body.innerHTML = '<a href="/tab">Tab</a>';
      const event = new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        ...(key === 'button' ? { button: 1 } : { [key]: true }),
      });

      document.querySelector('a')!.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
      expect(link).not.toHaveBeenCalled();
    }
  );

  it('leaves clicks that a component already handled', () => {
    runBeforeEach();
    document.body.innerHTML = '<a href="/handled">Handled</a>';
    const anchor = document.querySelector('a')!;
    anchor.addEventListener('click', (event) => event.preventDefault());

    anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

    expect(link).not.toHaveBeenCalled();
  });

  it('stops after the story', () => {
    runBeforeEach()();

    const event = clickLink('<a data-click href="/settings">Settings</a>');

    expect(event.defaultPrevented).toBe(false);
    expect(link).not.toHaveBeenCalled();
  });

  it('stops when core aborts a story that failed in its setup, as core drops its cleanup', () => {
    const abortController = new AbortController();
    runStoryBeforeEach({ abortSignal: abortController.signal });
    // A later `beforeEach` throws, so the story never mounts, and core aborts it on teardown
    abortController.abort();

    const event = clickLink('<a data-click href="/settings">Settings</a>');

    expect(event.defaultPrevented).toBe(false);
    expect(link).not.toHaveBeenCalled();
  });

  it('keeps going when core aborts a mounted story, such as on a hot update during play', () => {
    const abortController = new AbortController();
    runStoryBeforeEach({ abortSignal: abortController.signal });
    const [decorator] = svelteKitDecorators as Array<
      (story: () => unknown, context: unknown) => unknown
    >;
    decorator(() => ({}), { canvasElement: document.body, viewMode: 'story' });
    abortController.abort();

    const event = clickLink('<a data-click href="/settings">Settings</a>');

    expect(event.defaultPrevented).toBe(true);
  });

  it('works without a canvas, as in the load() of a portable story', () => {
    runStoryBeforeEach({ canvasElement: null });

    const event = clickLink('<a data-click href="/settings">Settings</a>');

    expect(event.defaultPrevented).toBe(true);
    expect(link).toHaveBeenCalledWith('/settings', event);
  });

  describe('in docs mode', () => {
    const click = (element: Element) => {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true });
      element.dispatchEvent(event);
      return event;
    };

    let canvases: HTMLElement[];
    let cleanups: (() => void)[];

    beforeEach(() => {
      document.body.innerHTML = `
        <a id="docs-link" href="?path=/docs/other">Docs page link</a>
        <div id="a"><a href="/a">A</a></div>
        <div id="b"><a href="/b">B</a></div>`;
      canvases = [document.querySelector('#a')!, document.querySelector('#b')!];
      cleanups = canvases.map((canvasElement) =>
        runStoryBeforeEach({ canvasElement, viewMode: 'docs' })!
      );
    });

    it('reports a click in a story once', () => {
      click(canvases[1].querySelector('a')!);

      expect(link).toHaveBeenCalledTimes(1);
      expect(link).toHaveBeenCalledWith('/b', expect.any(MouseEvent));
    });

    it('leaves the links of the docs page to the browser', () => {
      const event = click(document.querySelector('#docs-link')!);

      expect(event.defaultPrevented).toBe(false);
      expect(link).not.toHaveBeenCalled();
    });

    it('keeps intercepting a story after another story is torn down', () => {
      cleanups[0]();

      const event = click(canvases[1].querySelector('a')!);

      expect(event.defaultPrevented).toBe(true);
      expect(link).toHaveBeenCalledWith('/b', expect.any(MouseEvent));
    });
  });
});

describe('on a docs page', () => {
  // A render of a story on a docs page, with its own canvas element
  const setUpDocsStory = (id: string) => {
    const canvasElement = document.body.appendChild(document.createElement('div'));
    let abortController = new AbortController();
    const setUp = () => {
      // Core gives a remount a new signal
      if (abortController.signal.aborted) {
        abortController = new AbortController();
      }
      const abortSignal = abortController.signal;
      return runStoryBeforeEach({ id, viewMode: 'docs', canvasElement, abortSignal });
    };
    const cleanup = setUp();
    const mount = () =>
      mountStory({ canvasElement, viewMode: 'docs', abortSignal: abortController.signal });
    const abort = () => abortController.abort();
    // Leaving the docs page removes the canvas element of every story
    const remove = () => canvasElement.remove();
    return { abort, cleanup, mount, remove, setUpAgain: setUp };
  };

  it('throws when a story sets a mock while another story on the page is set up', () => {
    setUpDocsStory('story--a');
    setUpDocsStory('story--b');

    expect(() => {
      page.data = { user: 'Ada' };
    }).toThrowError(SvelteKitMocksSharedOnDocsPageError);
  });

  it('throws when a story is set up after another story on the page set a mock', () => {
    const a = setUpDocsStory('story--a');
    page.data = { user: 'Ada' };
    a.mount();

    expect(() => setUpDocsStory('story--b')).toThrowError(SvelteKitMocksSharedOnDocsPageError);
    // The story that set the mock keeps its setup
    expect(page.data).toEqual({ user: 'Ada' });
  });

  it.each([
    ['navigating', () => (navigating.type = 'link')],
    ['updated', () => (updated.current = true)],
    ['setAfterNavigate', () => setAfterNavigate({ type: 'link' })],
    ['a navigation spy', () => goto.mockImplementation(async () => {})],
    ['a forms spy', () => formAction.mockResolvedValue({ type: 'success', status: 201 })],
    ['the link spy', () => link.mockReturnValue(undefined)],
  ])('counts %s as setting a mock', (_, setMock) => {
    setUpDocsStory('story--a');
    setUpDocsStory('story--b');

    expect(setMock).toThrowError(SvelteKitMocksSharedOnDocsPageError);
  });

  it('allows a page of stories that set no mocks', () => {
    const a = setUpDocsStory('story--a');
    const b = setUpDocsStory('story--b');
    a.mount();
    b.mount();

    expect(() => setUpDocsStory('story--c')).not.toThrow();
  });

  it('allows the same story twice, as the primary story and in the list of stories', () => {
    setUpDocsStory('story--a');
    page.data = { user: 'Ada' };

    expect(() => setUpDocsStory('story--a')).not.toThrow();
  });

  it('counts a write into a default value as setting a mock', () => {
    const a = setUpDocsStory('story--a');
    setUpDocsStory('story--b');
    page.data.user = 'Ada';

    expect(() => a.mount()).toThrowError(SvelteKitMocksSharedOnDocsPageError);
  });

  it('allows a story set up later, after a rendered story wrote into a default value', () => {
    const a = setUpDocsStory('story--a');
    a.mount();
    // Such as in a play function, or when a form is submitted
    page.data.user = 'Ada';

    expect(() => setUpDocsStory('story--b').mount()).not.toThrow();
  });

  it('keeps checking a copy of a story that is still set up after the other copy rendered', () => {
    const primary = setUpDocsStory('story--a');
    setUpDocsStory('story--a');
    const b = setUpDocsStory('story--b');
    primary.mount();
    b.mount();

    // The copy of story A is still set up

    expect(() => {
      page.data = { user: 'Ada' };
    }).toThrowError(SvelteKitMocksSharedOnDocsPageError);
  });

  it('allows a rendered story to change the mocks after another story failed in its setup', () => {
    const a = setUpDocsStory('story--a');
    setUpDocsStory('story--b');
    a.mount();
    // A later `beforeEach` of story B throws, so it never mounts
    channel.emit(STORY_RENDER_PHASE_CHANGED, { newPhase: 'errored', storyId: 'story--b' });

    expect(() => {
      page.form = { error: 'Invalid email' };
    }).not.toThrow();
  });

  it('allows a rendered story to change the mocks, such as when a form is submitted', () => {
    const a = setUpDocsStory('story--a');
    const b = setUpDocsStory('story--b');
    a.mount();
    b.mount();

    expect(() => {
      page.form = { error: 'Invalid email' };
    }).not.toThrow();
  });

  it('keeps the mocks of a mounted story that renders again', () => {
    const a = setUpDocsStory('story--a');
    page.data = { user: 'Ada' };
    a.mount();

    a.setUpAgain();

    expect(page.data).toEqual({ user: 'Ada' });
  });

  it('throws when a story sets a mock as it renders again next to another story', () => {
    const a = setUpDocsStory('story--a');
    const b = setUpDocsStory('story--b');
    a.mount();
    b.mount();
    a.setUpAgain();

    expect(() => {
      page.data = { user: 'Ada' };
    }).toThrowError(SvelteKitMocksSharedOnDocsPageError);
  });

  it('throws when a story writes into a default value as it renders again next to another story', () => {
    const a = setUpDocsStory('story--a');
    const b = setUpDocsStory('story--b');
    a.mount();
    b.mount();
    a.setUpAgain();
    page.data.user = 'Ada';

    expect(() => a.mount()).toThrowError(SvelteKitMocksSharedOnDocsPageError);
  });

  it('allows stories to render again after a rendered story wrote into a default value', () => {
    const a = setUpDocsStory('story--a');
    const b = setUpDocsStory('story--b');
    a.mount();
    b.mount();
    page.data.user = 'Ada';

    expect(() => {
      a.setUpAgain();
      b.setUpAgain();
      a.mount();
      b.mount();
    }).not.toThrow();
  });

  it('throws when a story writes into a default value again as it renders again next to another story', () => {
    const a = setUpDocsStory('story--a');
    const b = setUpDocsStory('story--b');
    a.mount();
    b.mount();
    // Such as in a play function
    page.data.user = 'Ada';
    a.setUpAgain();
    page.data.user = 'Grace';

    expect(() => a.mount()).toThrowError(SvelteKitMocksSharedOnDocsPageError);
  });

  it('allows another story after a copy of a story reset the mocks while the first copy rendered again', () => {
    const primary = setUpDocsStory('story--a');
    primary.mount();
    page.data.user = 'Ada';
    primary.setUpAgain();
    setUpDocsStory('story--a').mount();
    primary.mount();

    expect(() => setUpDocsStory('story--b')).not.toThrow();
  });

  it('allows a story to render again after a rendered story wrote NaN into a default value', () => {
    const a = setUpDocsStory('story--a');
    const b = setUpDocsStory('story--b');
    a.mount();
    b.mount();
    page.data.total = NaN;
    a.setUpAgain();

    expect(() => a.mount()).not.toThrow();
  });

  it('allows a story set up while another story renders again, after a rendered story wrote into a default value', () => {
    const a = setUpDocsStory('story--a');
    a.mount();
    page.data.user = 'Ada';
    a.setUpAgain();

    expect(() => setUpDocsStory('story--b')).not.toThrow();
  });

  it('throws when a story is set up after another story wrote into a default value in its setup', () => {
    setUpDocsStory('story--a');
    page.data.user = 'Ada';

    expect(() => setUpDocsStory('story--b')).toThrowError(SvelteKitMocksSharedOnDocsPageError);
  });

  it('keeps the mocks of a mounted copy of a story when the other copy is removed', () => {
    const primary = setUpDocsStory('story--a');
    const copy = setUpDocsStory('story--a');
    page.data = { user: 'Ada' };
    primary.mount();
    copy.mount();

    // Core aborts only the copy it tears down, and runs the cleanups of both
    primary.abort();
    primary.cleanup();
    copy.cleanup();
    copy.setUpAgain();

    expect(page.data).toEqual({ user: 'Ada' });
  });

  it('resets the mocks when both copies of a story remount', () => {
    const primary = setUpDocsStory('story--a');
    const copy = setUpDocsStory('story--a');
    page.data = { user: 'Ada' };
    primary.mount();
    copy.mount();

    // In core's order
    primary.abort();
    primary.cleanup();
    copy.cleanup();
    copy.abort();
    primary.setUpAgain();
    copy.setUpAgain();

    expect(page.data).toEqual({});
  });

  it('starts over on the next docs page', () => {
    const a = setUpDocsStory('story--a');
    page.data = { user: 'Ada' };
    a.cleanup();

    expect(() => setUpDocsStory('story--b')).not.toThrow();
  });

  it('starts over on the next docs page after a story failed before core got its cleanup', () => {
    // Core runs the cleanups only when every `beforeEach` succeeds
    const a = setUpDocsStory('story--a');
    const b = setUpDocsStory('story--b');
    a.remove();
    b.remove();

    setUpDocsStory('story--c');

    expect(() => {
      page.data = { user: 'Ada' };
    }).not.toThrow();
  });

  it('allows any number of stories in story mode', () => {
    runStoryBeforeEach({ id: 'story--a' });
    runStoryBeforeEach({ id: 'story--b' });

    expect(() => {
      page.data = { user: 'Ada' };
    }).not.toThrow();
  });
});

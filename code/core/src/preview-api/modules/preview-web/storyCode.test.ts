// @vitest-environment happy-dom
import { type MockInstance, beforeEach, describe, expect, it, vi } from 'vitest';

import { Channel, type ChannelEvent } from 'storybook/internal/channels';
import {
  REQUEST_STORY_CODE,
  RESET_STORY_CODE,
  STORY_CODE_UPDATED,
  STORY_FINISHED,
  STORY_THREW_EXCEPTION,
  UPDATE_STORY_ARGS,
  UPDATE_STORY_CODE,
} from 'storybook/internal/core-events';
import type {
  ArgsStoryFn,
  ModuleExports,
  RenderContext,
  RenderFromCode,
  Renderer,
  StoryIndex,
} from 'storybook/internal/types';

import { addons, useState } from '../addons/index.ts';
import { PreviewWeb } from './PreviewWeb.tsx';
import { WebView } from './WebView.ts';

const OWN_ORIGIN = 'http://localhost:6006';
const storyId = 'button--primary';

const storyIndex: StoryIndex = {
  v: 5,
  entries: {
    [storyId]: {
      type: 'story',
      subtype: 'story',
      id: storyId,
      title: 'Button',
      name: 'Primary',
      importPath: './Button.stories.js',
    },
    'button--docs': {
      type: 'docs',
      id: 'button--docs',
      title: 'Button',
      name: 'Docs',
      importPath: './Button.stories.js',
      storiesImports: [],
      tags: ['autodocs'],
    },
  },
};

// Preview reads `fetch` once when it loads, so stub it before the imports run. Vitest unstubs
// globals before each test, but Preview keeps the function it read.
vi.hoisted(() => {
  vi.stubGlobal('fetch', async () => ({ status: 200, json: () => storyIndex }));
});

vi.mock('storybook/internal/client-logger');
vi.mock('./WebView');

const Button = () => 'button';
const play = vi.fn();
const storyExports = (overrides: ModuleExports = {}): ModuleExports => ({
  default: { title: 'Button', decorators: [(storyFn: () => string) => `decorated(${storyFn()})`] },
  Primary: { args: { label: 'Hello' }, play },
  __moduleScope: () => ({ Button }),
  ...overrides,
});

// What every drawing of a story drew last, by its canvas.
const drawn = new Map<unknown, unknown>();
const renderToCanvas = vi.fn(async ({ storyFn }: RenderContext<Renderer>, canvas: unknown) => {
  drawn.set(canvas, storyFn());
});
const render: ArgsStoryFn<Renderer> = (args) => `file(${args.label})`;
const typedRender =
  (code: string): ArgsStoryFn<Renderer> =>
  (args) =>
    `typed(${code}, ${args.label})`;
const renderFromCode = vi.fn<RenderFromCode<Renderer>>(async (code) => typedRender(code));

let channel: Channel;
let emit: MockInstance<Channel['emit']>;

const receive = (type: string, payload: unknown, source: string | undefined = OWN_ORIGIN) =>
  channel.receive({ type, args: [payload], from: 'manager', source } as ChannelEvent);

const storyCodeEvents = () =>
  emit.mock.calls.filter(([type]) => type === STORY_CODE_UPDATED).map(([, payload]) => payload);

const settled = () =>
  vi.waitFor(() =>
    expect(emit.mock.calls.filter(([type]) => type === STORY_FINISHED).length).toBe(
      renderToCanvas.mock.calls.length
    )
  );

async function createPreview({
  exports = storyExports(),
  annotations = {},
  search = `?id=${storyId}&viewMode=story`,
}: { exports?: ModuleExports; annotations?: object; search?: string } = {}) {
  location.search = search;
  const preview = new PreviewWeb<Renderer>(
    async () => exports,
    () => ({ render, renderToCanvas, renderFromCode, ...annotations })
  );
  await preview.ready();
  await vi.waitFor(() => expect(renderToCanvas).toHaveBeenCalled());
  await settled();
  return preview;
}

beforeEach(() => {
  vi.stubGlobal('origin', OWN_ORIGIN);
  vi.stubGlobal('location', { origin: OWN_ORIGIN, pathname: 'pathname', search: '' });
  vi.stubGlobal('parent', { location: { origin: OWN_ORIGIN } });
  vi.stubGlobal('history', { replaceState: vi.fn() });
  drawn.clear();
  renderToCanvas.mockClear();
  renderFromCode.mockClear();
  play.mockClear();
  channel = new Channel({});
  emit = vi.spyOn(channel, 'emit');
  addons.setChannel(channel);
  vi.mocked(WebView.prototype).prepareForStory.mockReturnValue('story-canvas' as any);
  vi.mocked(WebView.prototype).prepareForDocs.mockReturnValue('docs-canvas' as any);
});

describe('typed code from the manager', () => {
  it('draws the story from code posted on its own origin, with the names its file hands out', async () => {
    await createPreview();
    expect(drawn.get('story-canvas')).toBe('decorated(file(Hello))');

    receive(UPDATE_STORY_CODE, { storyId, code: '<Button />' });

    await vi.waitFor(() => expect(storyCodeEvents()).toEqual([{ storyId, code: '<Button />' }]));
    expect(drawn.get('story-canvas')).toBe('decorated(typed(<Button />, Hello))');
    expect(renderFromCode).toHaveBeenCalledWith('<Button />', {
      scope: { Button },
      onError: expect.any(Function),
    });
  });

  it('draws the story afresh at the first edit and at a reset, and in place between two edits', async () => {
    await createPreview();
    const afresh = () => renderToCanvas.mock.calls.at(-1)![0].forceRemount;

    receive(UPDATE_STORY_CODE, { storyId, code: '<Button />' });
    await vi.waitFor(() => expect(storyCodeEvents()).toHaveLength(1));
    expect(afresh()).toBe(true);

    receive(UPDATE_STORY_CODE, { storyId, code: '<Button primary />' });
    await vi.waitFor(() => expect(storyCodeEvents()).toHaveLength(2));
    expect(afresh()).toBe(false);

    receive(RESET_STORY_CODE, { storyId });
    await vi.waitFor(() => expect(drawn.get('story-canvas')).toBe('decorated(file(Hello))'));
    expect(afresh()).toBe(true);
  });

  it('draws a story whose render calls hooks of Storybook from typed code, and back', async () => {
    const withHooks: ArgsStoryFn<Renderer> = (args) => `file(${useState(args.label)[0]})`;
    await createPreview({
      exports: storyExports({ Primary: { args: { label: 'Hello' }, render: withHooks } }),
    });

    receive(UPDATE_STORY_CODE, { storyId, code: '<Button />' });
    await vi.waitFor(() =>
      expect(drawn.get('story-canvas')).toBe('decorated(typed(<Button />, Hello))')
    );
    receive(RESET_STORY_CODE, { storyId });
    await vi.waitFor(() => expect(drawn.get('story-canvas')).toBe('decorated(file(Hello))'));
    await settled();

    expect(emit.mock.calls.map(([type]) => type)).not.toContain(STORY_THREW_EXCEPTION);
  });

  it('draws typed code that arrives while a render that calls hooks of Storybook is on its way', async () => {
    let loads = 0;
    let finishLoading = () => {};
    const loader = async () => {
      loads += 1;
      if (loads === 2) {
        await new Promise<void>((resolve) => (finishLoading = resolve));
      }
    };
    const withHooks: ArgsStoryFn<Renderer> = (args) => `file(${useState(args.label)[0]})`;
    const story = { args: { label: 'Hello' }, render: withHooks, loaders: [loader] };
    await createPreview({ exports: storyExports({ Primary: story }) });

    receive(UPDATE_STORY_ARGS, { storyId, updatedArgs: { label: 'Bye' } });
    await vi.waitFor(() => expect(loads).toBe(2));
    receive(UPDATE_STORY_CODE, { storyId, code: '<Button />' });
    await vi.waitFor(() => expect(storyCodeEvents()).toHaveLength(1));
    finishLoading();

    await vi.waitFor(() =>
      expect(drawn.get('story-canvas')).toBe('decorated(typed(<Button />, Bye))')
    );
    await settled();
    expect(emit.mock.calls.map(([type]) => type)).not.toContain(STORY_THREW_EXCEPTION);
  });

  it('draws only the code typed last when two edits compile at once', async () => {
    await createPreview();
    let compileFirst = (_: ArgsStoryFn<Renderer>) => {};
    renderFromCode.mockReturnValueOnce(new Promise((resolve) => (compileFirst = resolve)));

    receive(UPDATE_STORY_CODE, { storyId, code: '<Button first />' });
    receive(UPDATE_STORY_CODE, { storyId, code: '<Button second />' });
    await vi.waitFor(() => expect(storyCodeEvents()).toHaveLength(1));
    compileFirst(typedRender('<Button first />'));
    await settled();

    expect(storyCodeEvents()).toEqual([{ storyId, code: '<Button second />' }]);
    expect(drawn.get('story-canvas')).toBe('decorated(typed(<Button second />, Hello))');
  });

  it('does not run the play function again', async () => {
    await createPreview();
    expect(play).toHaveBeenCalledTimes(1);

    receive(UPDATE_STORY_CODE, { storyId, code: '<Button />' });
    await vi.waitFor(() => expect(storyCodeEvents()).toHaveLength(1));

    expect(play).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['another origin', 'https://evil.example'],
    ['an opaque origin', 'null'],
    ['the websocket, which names no origin', undefined],
  ])('runs nothing posted from %s', async (_, source) => {
    await createPreview();
    // `undefined` would make `receive` fall back to the own origin.
    channel.receive({
      type: UPDATE_STORY_CODE,
      args: [{ storyId, code: '<Button />' }],
      from: 'elsewhere',
      ...(source && { source }),
    } as ChannelEvent);
    receive(REQUEST_STORY_CODE, { storyId });

    await vi.waitFor(() => expect(storyCodeEvents()).toEqual([{ storyId }]));
    expect(renderFromCode).not.toHaveBeenCalled();
    expect(drawn.get('story-canvas')).toBe('decorated(file(Hello))');
  });

  it('runs nothing when the preview itself is on an opaque origin', async () => {
    await createPreview();
    vi.stubGlobal('origin', 'null');

    receive(UPDATE_STORY_CODE, { storyId, code: '<Button />' }, 'null');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(renderFromCode).not.toHaveBeenCalled();
  });

  it('reports code that does not compile, and leaves the story as it last was', async () => {
    await createPreview();
    receive(UPDATE_STORY_CODE, { storyId, code: '<Button />' });
    await vi.waitFor(() => expect(storyCodeEvents()).toHaveLength(1));
    const draws = renderToCanvas.mock.calls.length;

    renderFromCode.mockRejectedValueOnce(new SyntaxError('Unexpected token'));
    receive(UPDATE_STORY_CODE, { storyId, code: '<Button' });

    await vi.waitFor(() =>
      expect(storyCodeEvents()[1]).toEqual({
        storyId,
        code: '<Button',
        error: { message: 'SyntaxError: Unexpected token' },
      })
    );
    expect(renderToCanvas).toHaveBeenCalledTimes(draws);
    expect(drawn.get('story-canvas')).toBe('decorated(typed(<Button />, Hello))');
  });

  it('reports code that throws when it is drawn, once, and draws the story as it was before', async () => {
    await createPreview();
    receive(UPDATE_STORY_CODE, { storyId, code: '<Button />' });
    await vi.waitFor(() => expect(storyCodeEvents()).toHaveLength(1));
    renderFromCode.mockImplementationOnce(async (code, { onError }) => () => {
      onError(new TypeError('size is not a string'));
      onError(new TypeError('size is not a string'));
      return 'nothing';
    });

    receive(UPDATE_STORY_CODE, { storyId, code: '<Button size={1} />' });

    await vi.waitFor(() => expect(storyCodeEvents()).toHaveLength(2));
    await vi.waitFor(() =>
      expect(drawn.get('story-canvas')).toBe('decorated(typed(<Button />, Hello))')
    );
    await settled();
    expect(storyCodeEvents().slice(1)).toEqual([
      {
        storyId,
        code: '<Button size={1} />',
        error: { message: 'TypeError: size is not a string' },
      },
    ]);
  });

  it('draws the story as its file has it when the first code typed for it throws', async () => {
    await createPreview();
    renderFromCode.mockImplementationOnce(async (code, { onError }) => () => {
      onError(new TypeError('size is not a string'));
      return 'nothing';
    });

    receive(UPDATE_STORY_CODE, { storyId, code: '<Button size={1} />' });

    await vi.waitFor(() => expect(storyCodeEvents()).toHaveLength(1));
    await vi.waitFor(() => expect(drawn.get('story-canvas')).toBe('decorated(file(Hello))'));
    await settled();
  });

  it('draws the story as its file has it once its code is reset', async () => {
    await createPreview();
    receive(UPDATE_STORY_CODE, { storyId, code: '<Button />' });
    await vi.waitFor(() => expect(storyCodeEvents()).toHaveLength(1));

    receive(RESET_STORY_CODE, { storyId });

    await vi.waitFor(() => expect(storyCodeEvents()[1]).toEqual({ storyId }));
    await vi.waitFor(() => expect(drawn.get('story-canvas')).toBe('decorated(file(Hello))'));
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('answers a request with the code last typed', async () => {
    await createPreview();
    renderFromCode.mockRejectedValueOnce(new SyntaxError('Unexpected token'));
    receive(UPDATE_STORY_CODE, { storyId, code: '<Button' });
    await vi.waitFor(() => expect(storyCodeEvents()).toHaveLength(1));

    receive(REQUEST_STORY_CODE, { storyId }, 'https://any.example');

    await vi.waitFor(() =>
      expect(storyCodeEvents()[1]).toEqual({
        storyId,
        code: '<Button',
        error: { message: 'SyntaxError: Unexpected token' },
      })
    );
  });

  it('says nothing about a story it does not have', async () => {
    await createPreview();

    receive(REQUEST_STORY_CODE, { storyId: 'button--of-another-storybook' });
    receive(UPDATE_STORY_CODE, { storyId: 'button--docs', code: '<Button />' });
    receive(REQUEST_STORY_CODE, { storyId });

    await vi.waitFor(() => expect(storyCodeEvents()).toEqual([{ storyId }]));
    expect(renderFromCode).not.toHaveBeenCalled();
  });

  it('drops what was typed when the file of the story changes', async () => {
    const preview = await createPreview();
    receive(UPDATE_STORY_CODE, { storyId, code: '<Button />' });
    await vi.waitFor(() => expect(storyCodeEvents()).toHaveLength(1));

    const changed = storyExports({ Primary: { args: { label: 'Changed' } } });
    await preview.onStoriesChanged({ importFn: async () => changed });

    await vi.waitFor(() => expect(storyCodeEvents()[1]).toEqual({ storyId }));
    await vi.waitFor(() => expect(drawn.get('story-canvas')).toBe('decorated(file(Changed))'));
  });

  it('keeps what was typed when another file changes', async () => {
    const exports = storyExports();
    const preview = await createPreview({ exports });
    receive(UPDATE_STORY_CODE, { storyId, code: '<Button />' });
    await vi.waitFor(() => expect(storyCodeEvents()).toHaveLength(1));

    await preview.onStoriesChanged({ importFn: async () => exports });
    receive(REQUEST_STORY_CODE, { storyId });

    await vi.waitFor(() => expect(storyCodeEvents()[1]).toEqual({ storyId, code: '<Button />' }));
    expect(drawn.get('story-canvas')).toBe('decorated(typed(<Button />, Hello))');
  });
});

describe('a story whose code cannot be edited', () => {
  const readOnly = async (options: Parameters<typeof createPreview>[0]) => {
    await createPreview(options);
    receive(UPDATE_STORY_CODE, { storyId, code: '<Button />' });
    await vi.waitFor(() => expect(storyCodeEvents()).toHaveLength(1));
    expect(renderFromCode).not.toHaveBeenCalled();
    return storyCodeEvents()[0];
  };

  it('says the renderer draws no typed code', async () => {
    expect(await readOnly({ annotations: { renderFromCode: undefined } })).toEqual({
      storyId,
      readOnly: 'renderer',
    });
  });

  it('says the file of the story hands out no names', async () => {
    expect(await readOnly({ exports: storyExports({ __moduleScope: undefined }) })).toEqual({
      storyId,
      readOnly: 'module-scope',
    });
  });

  it('says the play function mounts the story', async () => {
    const exports = storyExports({ Primary: { play: async ({ mount }: any) => mount() } });
    expect(await readOnly({ exports })).toEqual({ storyId, readOnly: 'mount' });
  });

  it('says docs.source.transform rewrites the code', async () => {
    const parameters = { docs: { source: { transform: (code: string) => code } } };
    expect(await readOnly({ exports: storyExports({ Primary: { parameters } }) })).toEqual({
      storyId,
      readOnly: 'source-transform',
    });
  });

  it('says the manager is on another origin', async () => {
    vi.stubGlobal('parent', {
      get location() {
        throw new DOMException('Blocked a frame from accessing a cross-origin frame.');
      },
    });
    expect(await readOnly({})).toEqual({ storyId, readOnly: 'origin' });
  });

  it('says the Content Security Policy forbids typed code, from the first try on', async () => {
    await createPreview();
    renderFromCode.mockRejectedValueOnce(new EvalError('unsafe-eval is not allowed'));

    receive(UPDATE_STORY_CODE, { storyId, code: '<Button />' });
    await vi.waitFor(() => expect(storyCodeEvents()).toEqual([{ storyId, readOnly: 'csp' }]));

    receive(UPDATE_STORY_CODE, { storyId, code: '<Button />' });
    await vi.waitFor(() => expect(storyCodeEvents()).toHaveLength(2));
    expect(renderFromCode).toHaveBeenCalledTimes(1);
  });
});

describe('typed code on a docs page', () => {
  const inline = { docs: { story: { inline: true } } };
  const docsPreview = async (parameters: object) => {
    location.search = '?id=button--docs&viewMode=docs';
    const exports = storyExports({ Primary: { args: { label: 'Hello' }, parameters } });
    const preview = new PreviewWeb<Renderer>(
      async () => exports,
      () => ({
        render,
        renderToCanvas,
        renderFromCode,
        parameters: { docs: { renderer: () => ({ render: async () => {}, unmount: () => {} }) } },
      })
    );
    await preview.ready();
    await vi.waitFor(() => expect(preview.currentRender?.type).toBe('docs'));
    return preview;
  };

  it('redraws every drawing of the story, also one drawn with its initial args', async () => {
    const preview = await docsPreview(inline);
    const story = await preview.loadStory({ storyId });
    const callbacks = { showMain: vi.fn(), showError: vi.fn(), showException: vi.fn() };
    preview.renderStoryToElement(story, 'first' as any, callbacks, { forceInitialArgs: true });
    preview.renderStoryToElement(story, 'second' as any, callbacks, { forceInitialArgs: false });
    await vi.waitFor(() => expect([...drawn.keys()]).toEqual(['first', 'second']));
    await settled();

    await preview.updateStoryCode({ storyId, code: '<Button />' });

    expect(storyCodeEvents()).toEqual([{ storyId, code: '<Button />' }]);
    expect(drawn.get('first')).toBe('decorated(typed(<Button />, Hello))');
    expect(drawn.get('second')).toBe('decorated(typed(<Button />, Hello))');
  });

  it('says a story the page draws in an iframe of its own cannot be edited', async () => {
    const preview = await docsPreview({ docs: { story: { inline: false } } });

    expect(await preview.storyCode({ storyId })).toEqual({ storyId, readOnly: 'iframe' });
  });

  it('edits a story although the manager is on another origin', async () => {
    vi.stubGlobal('parent', {
      get location() {
        throw new DOMException('Blocked a frame from accessing a cross-origin frame.');
      },
    });
    const preview = await docsPreview(inline);

    expect(await preview.storyCode({ storyId })).toEqual({ storyId });
  });
});

// @vitest-environment happy-dom
import { type MockInstance, beforeEach, describe, expect, it, vi } from 'vitest';

import { Channel, type ChannelEvent } from 'storybook/internal/channels';
import {
  PLAY_FUNCTION_THREW_EXCEPTION,
  SET_CURRENT_STORY,
  STORY_CODE_UPDATED,
  STORY_RENDER_PHASE_CHANGED,
  STORY_FINISHED,
  STORY_THREW_EXCEPTION,
  UPDATE_STORY_ARGS,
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

const receive = (type: string, payload: unknown) =>
  channel.receive({ type, args: [payload], from: 'manager', source: OWN_ORIGIN } as ChannelEvent);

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

describe('code typed for a story', () => {
  it('draws the story from typed code, with the names its file hands out', async () => {
    const preview = await createPreview();
    expect(drawn.get('story-canvas')).toBe('decorated(file(Hello))');

    await preview.updateStoryCode({ storyId, code: '<Button />' });

    expect(drawn.get('story-canvas')).toBe('decorated(typed(<Button />, Hello))');
    expect(await preview.storyCode({ storyId })).toEqual({ storyId, code: '<Button />' });
    expect(renderFromCode).toHaveBeenCalledWith('<Button />', {
      scope: { Button },
      render: expect.any(Function),
      onError: expect.any(Function),
    });
  });

  it("hands every edit the render of the story's file, not the render of the edit before", async () => {
    const preview = await createPreview();

    await preview.updateStoryCode({ storyId, code: '<Button />' });
    await preview.updateStoryCode({ storyId, code: '<Button primary />' });

    const renders = renderFromCode.mock.calls.map(([, { render: file }]) => file);
    expect(renders).toEqual([render, render]);
  });

  it('says only which story has other code, never the code', async () => {
    const preview = await createPreview();

    await preview.updateStoryCode({ storyId, code: '<Button />' });
    await preview.resetStoryCode({ storyId });

    expect(storyCodeEvents()).toEqual([{ storyId }, { storyId }]);
  });

  // `updateStoryCode` names the event that once carried typed code.
  it('takes no code from the channel', async () => {
    await createPreview();

    receive('updateStoryCode', { storyId, code: '<Button />' });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(renderFromCode).not.toHaveBeenCalled();
    expect(drawn.get('story-canvas')).toBe('decorated(file(Hello))');
  });

  it('draws the story afresh at the first edit and at a reset, and in place between two edits', async () => {
    const preview = await createPreview();
    const afresh = () => renderToCanvas.mock.calls.at(-1)![0].forceRemount;

    await preview.updateStoryCode({ storyId, code: '<Button />' });
    expect(afresh()).toBe(true);

    await preview.updateStoryCode({ storyId, code: '<Button primary />' });
    expect(afresh()).toBe(false);

    await preview.resetStoryCode({ storyId });
    expect(drawn.get('story-canvas')).toBe('decorated(file(Hello))');
    expect(afresh()).toBe(true);
  });

  it('draws a story whose render calls hooks of Storybook from typed code, and back', async () => {
    const withHooks: ArgsStoryFn<Renderer> = (args) => `file(${useState(args.label)[0]})`;
    const preview = await createPreview({
      exports: storyExports({ Primary: { args: { label: 'Hello' }, render: withHooks } }),
    });

    await preview.updateStoryCode({ storyId, code: '<Button />' });
    expect(drawn.get('story-canvas')).toBe('decorated(typed(<Button />, Hello))');
    await preview.resetStoryCode({ storyId });
    expect(drawn.get('story-canvas')).toBe('decorated(file(Hello))');
    await settled();

    expect(emit.mock.calls.map(([type]) => type)).not.toContain(STORY_THREW_EXCEPTION);
  });

  it('says the code is typed before a render that is on its way has drawn it', async () => {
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
    const preview = await createPreview({ exports: storyExports({ Primary: story }) });

    receive(UPDATE_STORY_ARGS, { storyId, updatedArgs: { label: 'Bye' } });
    await vi.waitFor(() => expect(loads).toBe(2));
    const drawnFromCode = preview.updateStoryCode({ storyId, code: '<Button />' });
    await vi.waitFor(() => expect(storyCodeEvents()).toHaveLength(1));
    expect(drawn.get('story-canvas')).toBe('decorated(file(Hello))');
    finishLoading();
    await drawnFromCode;

    await vi.waitFor(() =>
      expect(drawn.get('story-canvas')).toBe('decorated(typed(<Button />, Bye))')
    );
    await settled();
    expect(emit.mock.calls.map(([type]) => type)).not.toContain(STORY_THREW_EXCEPTION);
  });

  it('draws typed code after the drawing on screen called the render before it while it loaded', async () => {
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
    const preview = await createPreview({ exports: storyExports({ Primary: story }) });
    // What a decorator with state of its own calls when that state changes.
    const drawAgain = renderToCanvas.mock.calls[0]![0].storyFn;

    const drawnFromCode = preview.updateStoryCode({ storyId, code: '<Button />' });
    await vi.waitFor(() => expect(loads).toBe(2));
    drawAgain();
    finishLoading();
    await drawnFromCode;

    expect(drawn.get('story-canvas')).toBe('decorated(typed(<Button />, Hello))');
    await settled();
    expect(emit.mock.calls.map(([type]) => type)).not.toContain(STORY_THREW_EXCEPTION);
  });

  it('draws only the code typed last when two edits compile at once', async () => {
    const preview = await createPreview();
    let compileFirst = (_: ArgsStoryFn<Renderer>) => {};
    renderFromCode.mockReturnValueOnce(new Promise((resolve) => (compileFirst = resolve)));

    const first = preview.updateStoryCode({ storyId, code: '<Button first />' });
    await preview.updateStoryCode({ storyId, code: '<Button second />' });
    compileFirst(typedRender('<Button first />'));
    await first;
    await settled();

    expect(await preview.storyCode({ storyId })).toEqual({ storyId, code: '<Button second />' });
    expect(storyCodeEvents()).toHaveLength(1);
    expect(drawn.get('story-canvas')).toBe('decorated(typed(<Button second />, Hello))');
  });

  // A play function may open what the story shows, such as a menu: drawn afresh, the story is
  // opened again.
  it('plays the story again when typed code first draws it and when it is reset, not between', async () => {
    const preview = await createPreview();
    expect(play).toHaveBeenCalledTimes(1);

    await preview.updateStoryCode({ storyId, code: '<Button />' });
    await settled();
    expect(play).toHaveBeenCalledTimes(2);

    await preview.updateStoryCode({ storyId, code: '<Button second />' });
    await settled();
    expect(play).toHaveBeenCalledTimes(2);

    await preview.resetStoryCode({ storyId });
    await settled();
    expect(play).toHaveBeenCalledTimes(3);
  });

  // So the manager knows that renders still under way are replaced.
  it('says when a render draws the story afresh', async () => {
    const preview = await createPreview();
    const from = emit.mock.calls.length;
    const loading = () =>
      emit.mock.calls
        .slice(from)
        .filter(
          ([type, payload]) =>
            type === STORY_RENDER_PHASE_CHANGED && (payload as any).newPhase === 'loading'
        )
        .map(([, payload]) => (payload as any).remount);

    await preview.updateStoryCode({ storyId, code: '<Button />' });
    await settled();
    await preview.updateStoryCode({ storyId, code: '<Button second />' });
    await settled();

    expect(loading()).toEqual([true, undefined]);
  });

  // A play cannot be stopped: the one before runs to its end, but says nothing into the new run.
  it('lets a play still running report nothing once the story is drawn afresh again', async () => {
    const preview = await createPreview();
    const gate = () => {
      let open = () => {};
      play.mockImplementationOnce(() => new Promise<void>((resolve) => (open = resolve)));
      return () => open();
    };
    const releaseFirst = gate();
    const updating = preview.updateStoryCode({ storyId, code: '<Button />' });
    await vi.waitFor(() => expect(play).toHaveBeenCalledTimes(2));
    const releaseSecond = gate();
    const resetting = preview.resetStoryCode({ storyId });
    await vi.waitFor(() => expect(play).toHaveBeenCalledTimes(3));
    emit.mockClear();
    const phases = () =>
      emit.mock.calls
        .filter(([type]) => type === STORY_RENDER_PHASE_CHANGED)
        .map(([, payload]) => (payload as any).newPhase);

    releaseFirst();
    await updating;
    expect(phases()).toEqual([]);

    releaseSecond();
    await resetting;
    await vi.waitFor(() => expect(phases()).toContain('finished'));
    expect(phases().filter((phase) => phase === 'played')).toHaveLength(1);
    expect(drawn.get('story-canvas')).toBe('decorated(file(Hello))');
  });

  it('lets a play that fails once the story was drawn afresh again say nothing', async () => {
    const parameters = { throwPlayFunctionExceptions: true };
    const preview = await createPreview({
      exports: storyExports({ Primary: { args: { label: 'Hello' }, play, parameters } }),
    });
    let fail = () => {};
    play.mockImplementationOnce(
      () => new Promise<void>((_, reject) => (fail = () => reject(new Error('Gone'))))
    );
    const updating = preview.updateStoryCode({ storyId, code: '<Button />' });
    await vi.waitFor(() => expect(play).toHaveBeenCalledTimes(2));
    await preview.resetStoryCode({ storyId });
    await vi.waitFor(() => expect(play).toHaveBeenCalledTimes(3));
    emit.mockClear();

    fail();
    await updating;

    expect(emit).not.toHaveBeenCalledWith(PLAY_FUNCTION_THREW_EXCEPTION, expect.anything());
    expect(emit).not.toHaveBeenCalledWith(STORY_THREW_EXCEPTION, expect.anything());
    expect(drawn.get('story-canvas')).toBe('decorated(file(Hello))');
  });

  it('keeps the story drawn from typed code when its play function then fails', async () => {
    const parameters = { throwPlayFunctionExceptions: true };
    const preview = await createPreview({
      exports: storyExports({ Primary: { args: { label: 'Hello' }, play, parameters } }),
    });
    play.mockRejectedValueOnce(new Error('Unable to find a menu button'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await preview.updateStoryCode({ storyId, code: '<Button />' });
    await settled();

    expect(drawn.get('story-canvas')).toBe('decorated(typed(<Button />, Hello))');
    expect(emit).toHaveBeenCalledWith(PLAY_FUNCTION_THREW_EXCEPTION, expect.anything());
    expect(emit).not.toHaveBeenCalledWith(STORY_THREW_EXCEPTION, expect.anything());
  });

  it('reports code that does not compile, and leaves the story as it last was', async () => {
    const preview = await createPreview();
    await preview.updateStoryCode({ storyId, code: '<Button />' });
    const draws = renderToCanvas.mock.calls.length;

    renderFromCode.mockRejectedValueOnce(new SyntaxError('Unexpected token'));
    await preview.updateStoryCode({ storyId, code: '<Button' });

    expect(await preview.storyCode({ storyId })).toEqual({
      storyId,
      code: '<Button',
      error: { message: 'This does not compile.' },
    });
    expect(storyCodeEvents()).toHaveLength(2);
    expect(renderToCanvas).toHaveBeenCalledTimes(draws);
    expect(drawn.get('story-canvas')).toBe('decorated(typed(<Button />, Hello))');
  });

  it('says the line a renderer names where code of more than one line does not compile', async () => {
    const preview = await createPreview();
    const error = Object.assign(new SyntaxError('Unexpected token'), { codeLine: 2 });
    renderFromCode.mockRejectedValueOnce(error).mockRejectedValueOnce(error);

    await preview.updateStoryCode({ storyId, code: '<div>\n  <Button' });
    expect(await preview.storyCode({ storyId })).toMatchObject({
      error: { message: 'This does not compile: see line 2.' },
    });

    await preview.updateStoryCode({ storyId, code: '<Button' });
    expect(await preview.storyCode({ storyId })).toMatchObject({
      error: { message: 'This does not compile.' },
    });
  });

  it('reports code that throws when it is drawn, once, and draws the story as it was before', async () => {
    const preview = await createPreview();
    await preview.updateStoryCode({ storyId, code: '<Button />' });
    renderFromCode.mockImplementationOnce(async (code, { onError }) => () => {
      onError(new TypeError('size is not a string'));
      onError(new TypeError('size is not a string'));
      return 'nothing';
    });

    await preview.updateStoryCode({ storyId, code: '<Button size={1} />' });

    await vi.waitFor(() =>
      expect(drawn.get('story-canvas')).toBe('decorated(typed(<Button />, Hello))')
    );
    await settled();
    expect(await preview.storyCode({ storyId })).toEqual({
      storyId,
      code: '<Button size={1} />',
      error: { message: 'This does not render: size is not a string' },
    });
    // The first code, the second code, and once that the second threw.
    expect(storyCodeEvents()).toHaveLength(3);
  });

  it('draws the story as it was before two edits that throw a moment after they are drawn', async () => {
    const preview = await createPreview();
    await preview.updateStoryCode({ storyId, code: '<Button />' });
    const throwsLater: RenderFromCode<Renderer> =
      async (code, { onError }) =>
      () => {
        setTimeout(() => onError(new TypeError(`${code} threw`)), 20);
        return 'nothing';
      };
    renderFromCode.mockImplementationOnce(throwsLater).mockImplementationOnce(throwsLater);

    const first = preview.updateStoryCode({ storyId, code: '<Button size={1} />' });
    await new Promise((resolve) => setTimeout(resolve, 5));
    await preview.updateStoryCode({ storyId, code: '<Button size={2} />' });
    await first;

    await vi.waitFor(() =>
      expect(drawn.get('story-canvas')).toBe('decorated(typed(<Button />, Hello))')
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(drawn.get('story-canvas')).toBe('decorated(typed(<Button />, Hello))');
  });

  it('draws the story as its file has it when the first code typed for it throws', async () => {
    const preview = await createPreview();
    renderFromCode.mockImplementationOnce(async (code, { onError }) => () => {
      onError(new TypeError('size is not a string'));
      return 'nothing';
    });

    await preview.updateStoryCode({ storyId, code: '<Button size={1} />' });

    await vi.waitFor(() => expect(drawn.get('story-canvas')).toBe('decorated(file(Hello))'));
    await settled();
  });

  it('draws the story as its file has it once its code is reset', async () => {
    const preview = await createPreview();
    await preview.updateStoryCode({ storyId, code: '<Button />' });

    await preview.resetStoryCode({ storyId });

    expect(await preview.storyCode({ storyId })).toEqual({ storyId });
    expect(drawn.get('story-canvas')).toBe('decorated(file(Hello))');
  });

  // Only where a project has play functions throw: by default they fail in the Interactions panel.
  it('shows a play function that fails on the render of the file again, also after a reset', async () => {
    const parameters = { throwPlayFunctionExceptions: true };
    const preview = await createPreview({
      exports: storyExports({ Primary: { args: { label: 'Hello' }, play, parameters } }),
    });
    await preview.updateStoryCode({ storyId, code: '<Button />' });
    await settled();
    play.mockRejectedValueOnce(new Error('Unable to find a menu button'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await preview.resetStoryCode({ storyId });

    await vi.waitFor(() =>
      expect(emit).toHaveBeenCalledWith(STORY_THREW_EXCEPTION, expect.anything())
    );
  });

  it('says the names the file of a story hands out, and none for a story it does not have', async () => {
    const preview = await createPreview();

    expect(await preview.storyCodeNames({ storyId })).toEqual(['Button']);
    expect(await preview.storyCodeNames({ storyId: 'button--of-another-storybook' })).toEqual([]);
  });

  it('says and does nothing for a story it does not have', async () => {
    const preview = await createPreview();

    expect(await preview.storyCode({ storyId: 'button--of-another-storybook' })).toBeUndefined();
    await preview.updateStoryCode({ storyId: 'button--docs', code: '<Button />' });

    expect(storyCodeEvents()).toEqual([]);
    expect(renderFromCode).not.toHaveBeenCalled();
  });

  it('drops what was typed when the file of the story changes', async () => {
    const preview = await createPreview();
    await preview.updateStoryCode({ storyId, code: '<Button />' });

    const changed = storyExports({ Primary: { args: { label: 'Changed' } } });
    await preview.onStoriesChanged({ importFn: async () => changed });

    await vi.waitFor(() => expect(storyCodeEvents()).toHaveLength(2));
    expect(await preview.storyCode({ storyId })).toEqual({ storyId });
    await vi.waitFor(() => expect(drawn.get('story-canvas')).toBe('decorated(file(Changed))'));
  });

  it('keeps what was typed when another file changes', async () => {
    const exports = storyExports();
    const preview = await createPreview({ exports });
    await preview.updateStoryCode({ storyId, code: '<Button />' });

    await preview.onStoriesChanged({ importFn: async () => exports });

    expect(await preview.storyCode({ storyId })).toEqual({ storyId, code: '<Button />' });
    expect(drawn.get('story-canvas')).toBe('decorated(typed(<Button />, Hello))');
  });
});

describe('the args of typed code', () => {
  const withArgs = storyExports({
    Primary: { args: { label: 'Hi' }, render: (args: object) => args },
  });
  // As the renderer's dialect registers itself in the preview.
  const drawnByRender = () =>
    vi.stubGlobal(Symbol.for('storybook/code-element/dialect') as unknown as string, {
      drawnByRender: true,
    });

  it("are drawn with typed markup by the story's own render that takes them", async () => {
    drawnByRender();
    const preview = await createPreview({ exports: withArgs });
    expect(await preview.storyCode({ storyId })).toEqual({ storyId, drawnWithArgs: true });
  });

  it('are not where the dialect draws typed code itself', async () => {
    const preview = await createPreview({ exports: withArgs });
    expect(await preview.storyCode({ storyId })).toEqual({ storyId });
  });

  it('are not where the renderer draws the story, or its own render takes none', async () => {
    drawnByRender();
    expect(await (await createPreview()).storyCode({ storyId })).toEqual({ storyId });
    const without = storyExports({ Primary: { render: () => 'none' } });
    expect(await (await createPreview({ exports: without })).storyCode({ storyId })).toEqual({
      storyId,
    });
  });
});

describe('a story whose code cannot be edited', () => {
  const readOnly = async (options: Parameters<typeof createPreview>[0]) => {
    const preview = await createPreview(options);
    await preview.updateStoryCode({ storyId, code: '<Button />' });
    expect(renderFromCode).not.toHaveBeenCalled();
    return preview.storyCode({ storyId });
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

  it('says the page that frames the preview is on another origin', async () => {
    vi.stubGlobal('parent', {
      get location() {
        throw new DOMException('Blocked a frame from accessing a cross-origin frame.');
      },
    });
    expect(await readOnly({})).toEqual({ storyId, readOnly: 'origin' });
  });

  it('says any window may speak on its channel, and draws nothing it is given', async () => {
    vi.stubGlobal('INSECURE_IFRAME_MESSAGING', true);
    expect(await readOnly({})).toEqual({ storyId, readOnly: 'insecure-iframe-messaging' });
  });

  it('says the Content Security Policy forbids typed code, from the first try on', async () => {
    const preview = await createPreview();
    renderFromCode.mockRejectedValueOnce(new EvalError('unsafe-eval is not allowed'));

    await preview.updateStoryCode({ storyId, code: '<Button />' });
    expect(await preview.storyCode({ storyId })).toEqual({ storyId, readOnly: 'csp' });
    expect(storyCodeEvents()).toHaveLength(1);

    await preview.updateStoryCode({ storyId, code: '<Button />' });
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

    expect(drawn.get('first')).toBe('decorated(typed(<Button />, Hello))');
    expect(drawn.get('second')).toBe('decorated(typed(<Button />, Hello))');
  });

  it('says a story the page draws in an iframe of its own cannot be edited', async () => {
    const preview = await docsPreview({ docs: { story: { inline: false } } });

    expect(await preview.storyCode({ storyId })).toEqual({ storyId, readOnly: 'iframe' });
  });

  it('shows no code typed on its story page for a story the docs page draws in an iframe', async () => {
    const preview = await createPreview({
      exports: storyExports({
        Primary: { args: { label: 'Hello' }, parameters: { docs: { story: { inline: false } } } },
      }),
      annotations: {
        parameters: { docs: { renderer: () => ({ render: async () => {}, unmount: () => {} }) } },
      },
    });
    await preview.updateStoryCode({ storyId, code: '<Button />' });
    expect(await preview.storyCode({ storyId })).toEqual({ storyId, code: '<Button />' });

    receive(SET_CURRENT_STORY, { storyId: 'button--docs', viewMode: 'docs' });
    await vi.waitFor(() => expect(preview.currentRender?.type).toBe('docs'));

    expect(await preview.storyCode({ storyId })).toEqual({ storyId, readOnly: 'iframe' });
  });

  it('edits no story of a docs page that a page on another origin frames', async () => {
    vi.stubGlobal('parent', {
      get location() {
        throw new DOMException('Blocked a frame from accessing a cross-origin frame.');
      },
    });
    const preview = await docsPreview(inline);

    await preview.updateStoryCode({ storyId, code: '<Button />' });

    expect(await preview.storyCode({ storyId })).toEqual({ storyId, readOnly: 'origin' });
    expect(renderFromCode).not.toHaveBeenCalled();
  });
});

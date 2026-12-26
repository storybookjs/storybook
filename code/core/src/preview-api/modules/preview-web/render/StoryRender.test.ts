// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Channel } from 'storybook/internal/channels';
import {
  STORY_FINISHED,
  STORY_RENDERED,
  STORY_RENDER_PHASE_CHANGED,
} from 'storybook/internal/core-events';
import { ArgTypesRemovedFromStoryContextError } from 'storybook/internal/preview-errors';
import type {
  PreparedStory,
  Renderer,
  StoryContext,
  StoryIndexEntry,
} from 'storybook/internal/types';

import { ReporterAPI, type StoryStore } from '../../store/index.ts';
import { PREPARE_ABORTED } from './Render.ts';
import { StoryRender, serializeError } from './StoryRender.ts';
import { waitForAnimations } from './animation-utils.ts';

// happy-dom has no document.getAnimations, so the completing phase would never wait.
vi.mock('./animation-utils.ts', { spy: true });

const entry = {
  type: 'story',
  subtype: 'story',
  id: 'component--a',
  name: 'A',
  title: 'component',
  importPath: './component.stories.ts',
} as StoryIndexEntry;

const createGate = (): [Promise<void>, () => void] => {
  let openGate = () => {};
  const gate = new Promise<void>((resolve) => {
    openGate = resolve;
  });
  return [gate, openGate];
};
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

window.location = { reload: vi.fn() } as any;

const mountSpy = vi.fn(async (context) => {
  await context.renderToCanvas();
  return context.canvas;
});

const buildStory = (overrides: Partial<PreparedStory> = {}): PreparedStory =>
  ({
    id: 'id',
    title: 'title',
    name: 'name',
    tags: [],
    applyLoaders: vi.fn(),
    applyBeforeEach: vi.fn(() => []),
    applyAfterEach: vi.fn(),
    unboundStoryFn: vi.fn(),
    playFunction: vi.fn(),
    mount: (context: StoryContext) => () => mountSpy(context),
    ...overrides,
  }) as any;

const buildStore = (overrides: Partial<StoryStore<Renderer>> = {}): StoryStore<Renderer> =>
  ({
    getStoryContext: () => ({
      reporting: new ReporterAPI(),
    }),
    addCleanupCallbacks: vi.fn(),
    cleanupStory: vi.fn(),
    ...overrides,
  }) as any;

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('StoryRender', () => {
  it('does run play function if passed autoplay=true', async () => {
    const story = buildStory();
    const render = new StoryRender(
      new Channel({}),
      buildStore(),
      vi.fn() as any,
      {} as any,
      entry.id,
      'story',
      { autoplay: true },
      story
    );

    await render.renderToElement({} as any);
    expect(story.playFunction).toHaveBeenCalled();
  });

  it('does not run play function if passed autoplay=false', async () => {
    const story = buildStory();
    const render = new StoryRender(
      new Channel({}),
      buildStore(),
      vi.fn() as any,
      {} as any,
      entry.id,
      'story',
      { autoplay: false },
      story
    );

    await render.renderToElement({} as any);
    expect(story.playFunction).not.toHaveBeenCalled();
  });

  it('only rerenders once when triggered multiple times while pending', async () => {
    // Arrange - setup StoryRender and async gate blocking applyLoaders
    const [loaderGate, openLoaderGate] = createGate();
    const renderToScreen = vi.fn();

    const story = buildStory({
      applyLoaders: vi.fn(() => loaderGate as any),
    });
    const render = new StoryRender(
      new Channel({}),
      buildStore(),
      renderToScreen,
      {} as any,
      entry.id,
      'story',
      { autoplay: true },
      story
    );
    // Arrange - render (blocked by loaders)
    render.renderToElement({} as any);
    expect(story.applyLoaders).toHaveBeenCalledOnce();
    expect(render.phase).toBe('loading');

    // Act - rerender 3x
    render.rerender();
    render.rerender();
    render.rerender();

    // Assert - still loading, not yet rendered
    expect(story.applyLoaders).toHaveBeenCalledOnce();
    expect(render.phase).toBe('loading');
    expect(renderToScreen).not.toHaveBeenCalled();

    // Act - finish loading
    openLoaderGate();

    // Assert - loaded and rendered twice, played once
    await vi.waitFor(async () => {
      expect(story.applyLoaders).toHaveBeenCalledTimes(2);
      expect(renderToScreen).toHaveBeenCalledTimes(2);
      expect(story.playFunction).toHaveBeenCalledOnce();
    });
  });

  it('calls mount if play function does not destructure mount', async () => {
    const story = buildStory({
      playFunction: () => {},
    });
    const render = new StoryRender(
      new Channel({}),
      buildStore(),
      vi.fn() as any,
      {} as any,
      entry.id,
      'story',
      { autoplay: true },
      story
    );

    await render.renderToElement({} as any);
    expect(mountSpy).toHaveBeenCalledOnce();
  });

  it('hides argTypes from lifecycle hooks but passes them to the renderer', async () => {
    const argTypes = { label: { name: 'label' } };
    const hookContexts: StoryContext[] = [];
    const story = buildStory({
      applyLoaders: vi.fn(async (context) => {
        hookContexts.push(context);
        return {};
      }),
      applyBeforeEach: vi.fn(async (context) => {
        hookContexts.push(context);
        return [];
      }),
      playFunction: vi.fn(async (context) => {
        hookContexts.push(context);
        await context.step('step', async (stepContext: StoryContext) => {
          hookContexts.push(stepContext);
        });
      }),
      applyAfterEach: vi.fn(async (context) => {
        hookContexts.push(context);
      }),
      runStep: vi.fn((label, play, context) => play(context)),
    });
    const renderToScreen = vi.fn();
    const render = new StoryRender(
      new Channel({}),
      buildStore({
        getStoryContext: () => ({ argTypes, reporting: new ReporterAPI() }) as any,
      }),
      renderToScreen,
      {} as any,
      entry.id,
      'story',
      { autoplay: true },
      story
    );

    await render.renderToElement({} as any);

    expect(hookContexts).toHaveLength(5);
    for (const context of hookContexts) {
      expect(() => context.argTypes).toThrow(ArgTypesRemovedFromStoryContextError);
      expect('argTypes' in context).toBe(false);
    }
    expect(renderToScreen.mock.calls[0][0].storyContext.argTypes).toBe(argTypes);
  });

  it('does not call mount twice if mount called in play function', async () => {
    const story = buildStory({
      usesMount: true,
      playFunction: async ({ mount }) => {
        await mount();
      },
    });
    const render = new StoryRender(
      new Channel({}),
      buildStore(),
      vi.fn() as any,
      {} as any,
      entry.id,
      'story',
      { autoplay: true },
      story
    );

    await render.renderToElement({} as any);
    expect(mountSpy).toHaveBeenCalledOnce();
  });

  it('errors if play function calls mount without destructuring', async () => {
    const story = buildStory({
      playFunction: async (context) => {
        await context.mount();
      },
    });
    const view = { showException: vi.fn() };
    const render = new StoryRender(
      new Channel({}),
      buildStore(),
      vi.fn() as any,
      view as any,
      entry.id,
      'story',
      { autoplay: true },
      story
    );

    await render.renderToElement({} as any);
    expect(view.showException).toHaveBeenCalled();
  });

  it('errors if play function destructures mount but does not call it', async () => {
    const story = buildStory({
      usesMount: true,
      playFunction: async ({ mount }) => {
        // forget to call mount
      },
    });
    const view = { showException: vi.fn() };
    const render = new StoryRender(
      new Channel({}),
      buildStore(),
      vi.fn() as any,
      view as any,
      entry.id,
      'story',
      { autoplay: true },
      story
    );

    await render.renderToElement({} as any);
    expect(view.showException).toHaveBeenCalled();
  });

  it('enters rendering phase during play if play function calls mount', async () => {
    const actualMount = vi.fn(async (context) => {
      await context.renderToCanvas();
      expect(render.phase).toBe('rendering');
      return context.canvas;
    });
    const story = buildStory({
      mount: (context) => () => actualMount(context) as any,
      usesMount: true,
      playFunction: async ({ mount }) => {
        expect(render.phase).toBe('loading');
        await mount();
        expect(render.phase).toBe('playing');
      },
    });
    const render = new StoryRender(
      new Channel({}),
      buildStore(),
      vi.fn(() => {
        expect(render.phase).toBe('rendering');
      }) as any,
      {} as any,
      entry.id,
      'story',
      { autoplay: true },
      story
    );

    await render.renderToElement({} as any);
    expect(actualMount).toHaveBeenCalled();
  });

  it('should handle the "finished" phase correctly when the story finishes successfully', async () => {
    // Arrange - setup StoryRender and async gate blocking finished phase
    const [finishGate, resolveFinishGate] = createGate();
    const story = buildStory({
      playFunction: vi.fn(async () => {
        await finishGate;
      }),
    });
    const store = buildStore();

    const channel = new Channel({});
    const emitSpy = vi.spyOn(channel, 'emit');

    const render = new StoryRender(
      channel,
      store,
      vi.fn() as any,
      {} as any,
      entry.id,
      'story',
      { autoplay: true },
      story
    );

    // Act - render, resolve finish gate, teardown
    render.renderToElement({} as any);
    await tick(); // go from 'loading' to 'rendering' phase
    resolveFinishGate();
    await tick(); // go from 'rendering' to 'finished' phase
    render.teardown();

    // Assert - ensure finished phase is handled correctly
    expect(render.phase).toBe('finished');
    expect(emitSpy).toHaveBeenCalledWith(STORY_FINISHED, {
      reporters: [],
      status: 'success',
      storyId: 'id',
    });
  });

  it('should handle the "finished" phase correctly when the story throws an error', async () => {
    // Arrange - setup StoryRender and async gate blocking finished phase
    const [finishGate, rejectFinishGate] = createGate();
    const error = new Error('Test error');
    const story = buildStory({
      parameters: {},
      playFunction: vi.fn(async () => {
        await finishGate;
        throw error;
      }),
    });
    const store = buildStore();

    const channel = new Channel({});
    const emitSpy = vi.spyOn(channel, 'emit');

    const render = new StoryRender(
      channel,
      store,
      vi.fn() as any,
      {
        showException: vi.fn(),
      } as any,
      entry.id,
      'story',
      { autoplay: true },
      story
    );

    // Act - render, reject finish gate, teardown
    render.renderToElement({} as any);
    await tick(); // go from 'loading' to 'rendering' phase
    rejectFinishGate();
    await tick(); // go from 'rendering' to 'finished' phase
    render.teardown();

    // Assert - ensure finished phase is handled correctly
    expect(render.phase).toBe('finished');
    expect(emitSpy).toHaveBeenCalledWith(STORY_FINISHED, {
      reporters: [],
      status: 'error',
      storyId: 'id',
    });
  });

  describe('when the play function throws', () => {
    const renderWithThrowingPlay = async () => {
      const story = buildStory({
        parameters: {},
        playFunction: vi.fn(async () => {
          throw new Error('Test error');
        }),
      });
      const render = new StoryRender(
        new Channel({}),
        buildStore(),
        vi.fn() as any,
        { showException: vi.fn() } as any,
        entry.id,
        'story',
        { autoplay: true },
        story
      );
      await render.renderToElement({} as any);
      return render;
    };

    it('forwards key presses to the manager', async () => {
      const render = await renderWithThrowingPlay();

      expect(render.disableKeyListeners).toBe(false);
    });

    it('removes its unhandled error listeners', async () => {
      const addSpy = vi.spyOn(window, 'addEventListener');
      const removeSpy = vi.spyOn(window, 'removeEventListener');

      await renderWithThrowingPlay();

      const added = addSpy.mock.calls.filter(
        ([type]) => type === 'error' || type === 'unhandledrejection'
      );
      expect(added).toHaveLength(2);
      added.forEach(([type, listener]) => {
        expect(removeSpy).toHaveBeenCalledWith(type, listener);
      });
    });
  });

  describe('teardown', () => {
    it('throws PREPARE_ABORTED if torndown during prepare', async () => {
      const [importGate, openImportGate] = createGate();
      const mockStore = buildStore({
        loadStory: vi.fn(async () => {
          await importGate;
          return {};
        }) as any,
      });

      const render = new StoryRender(
        new Channel({}),
        mockStore,
        vi.fn(),
        {} as any,
        entry.id,
        'story'
      );

      const preparePromise = render.prepare();

      render.teardown();

      openImportGate();

      await expect(preparePromise).rejects.toThrowError(PREPARE_ABORTED);
    });

    it('accounts for both completing passes when a remount supersedes them', async () => {
      const [gate, release] = createGate();
      vi.mocked(waitForAnimations)
        .mockImplementationOnce(() => gate)
        .mockImplementationOnce(() => gate);
      const channel = new Channel({});
      const phases: string[] = [];
      channel.on(STORY_RENDER_PHASE_CHANGED, ({ newPhase }) => phases.push(newPhase));
      const render = new StoryRender(
        channel,
        buildStore(),
        () => {},
        { showMain: vi.fn(), showError: vi.fn(), showException: vi.fn() },
        entry.id,
        'story',
        { autoplay: true },
        buildStory({ playFunction: undefined })
      );

      const first = render.renderToElement(document.createElement('div'));
      await vi.waitFor(() => expect(render.phase).toBe('completing'));
      const second = render.rerender();
      await vi.waitFor(() => expect(phases.filter((p) => p === 'completing')).toHaveLength(2));
      await render.remount();
      release();
      await Promise.all([first, second]);

      expect(phases.filter((p) => p === 'loading')).toHaveLength(3);
      expect(phases.filter((p) => p === 'finished')).toHaveLength(1);
      expect(phases.filter((p) => p === 'aborted')).toHaveLength(2);
    });

    it('aborts the outstanding pass if the first pass finished before remount', async () => {
      const [gate, release] = createGate();
      const [secondGate, releaseSecond] = createGate();
      vi.mocked(waitForAnimations)
        .mockImplementationOnce(() => gate)
        .mockImplementationOnce(() => secondGate);
      const channel = new Channel({});
      const phases: string[] = [];
      channel.on(STORY_RENDER_PHASE_CHANGED, ({ newPhase }) => phases.push(newPhase));
      const render = new StoryRender(
        channel,
        buildStore(),
        () => {},
        { showMain: vi.fn(), showError: vi.fn(), showException: vi.fn() },
        entry.id,
        'story',
        { autoplay: true },
        buildStory({ playFunction: undefined })
      );

      const first = render.renderToElement(document.createElement('div'));
      await vi.waitFor(() => expect(render.phase).toBe('completing'));
      const second = render.rerender();
      await vi.waitFor(() => expect(phases.filter((p) => p === 'completing')).toHaveLength(2));
      release();
      await first;
      await render.remount();
      releaseSecond();
      await second;

      expect(phases.filter((p) => p === 'loading')).toHaveLength(3);
      expect(phases.filter((p) => p === 'finished')).toHaveLength(2);
      expect(phases.filter((p) => p === 'aborted')).toHaveLength(1);
    });

    it('reports the end of a render that a remount replaces during the completing phase', async () => {
      const [completingGate, openCompletingGate] = createGate();
      vi.mocked(waitForAnimations).mockImplementationOnce(() => completingGate);
      const channel = new Channel({});
      const emitSpy = vi.spyOn(channel, 'emit');
      const render = new StoryRender(
        channel,
        buildStore(),
        vi.fn() as any,
        {} as any,
        entry.id,
        'story',
        { autoplay: true },
        buildStory({ playFunction: undefined })
      );

      render.renderToElement({} as any);
      await vi.waitFor(() => expect(render.phase).toBe('completing'));
      const readPhases = () =>
        emitSpy.mock.calls
          .filter(([event]) => event === STORY_RENDER_PHASE_CHANGED)
          .map(([, { newPhase }]) => newPhase);
      const remount = render.remount();
      await vi.waitFor(() =>
        expect(readPhases().filter((phase) => phase === 'loading')).toHaveLength(2)
      );
      openCompletingGate();
      await remount;

      const phases = readPhases();
      expect(phases.filter((phase) => phase === 'aborted')).toHaveLength(1);
      expect(phases.filter((phase) => phase === 'finished')).toHaveLength(1);
      expect(phases.indexOf('aborted')).toBeLessThan(phases.lastIndexOf('loading'));
    });

    it('stops after the completing phase when torn down during it', async () => {
      const [completingGate, openCompletingGate] = createGate();
      vi.mocked(waitForAnimations).mockImplementationOnce(() => completingGate);
      const story = buildStory({ playFunction: undefined });
      const channel = new Channel({});
      const emitSpy = vi.spyOn(channel, 'emit');
      const render = new StoryRender(
        channel,
        buildStore(),
        vi.fn() as any,
        {} as any,
        entry.id,
        'story',
        { autoplay: true },
        story
      );

      render.renderToElement({} as any);
      await vi.waitFor(() => expect(render.phase).toBe('completing'));
      await render.teardown();
      openCompletingGate();
      await tick();

      const phases = emitSpy.mock.calls
        .filter(([event]) => event === STORY_RENDER_PHASE_CHANGED)
        .map(([, { newPhase }]) => newPhase);
      expect(phases).toEqual(['loading', 'rendering', 'completing', 'aborted']);
      expect(emitSpy).not.toHaveBeenCalledWith(STORY_RENDERED, expect.anything());
      expect(emitSpy).not.toHaveBeenCalledWith(STORY_FINISHED, expect.anything());
      expect(story.applyAfterEach).not.toHaveBeenCalled();
    });

    it('cleans up once when several callers tear it down', async () => {
      const store = buildStore();
      const teardownCanvas = vi.fn();
      const render = new StoryRender(
        new Channel({}),
        store,
        vi.fn(async () => teardownCanvas) as any,
        {} as any,
        entry.id,
        'story',
        { autoplay: true },
        buildStory()
      );
      await render.renderToElement({} as any);

      await Promise.all([render.teardown(), render.teardown()]);

      expect(store.cleanupStory).toHaveBeenCalledOnce();
      expect(teardownCanvas).toHaveBeenCalledOnce();
    });

    it('leaves the story cleanups alone when torn down before it rendered', async () => {
      const store = buildStore();
      const render = new StoryRender(
        new Channel({}),
        store,
        vi.fn() as any,
        {} as any,
        entry.id,
        'story',
        { autoplay: true },
        buildStory()
      );

      await render.teardown();

      expect(store.cleanupStory).not.toHaveBeenCalled();
    });

    it('leaves the story cleanups alone when its preparation is aborted', async () => {
      const [importGate, openImportGate] = createGate();
      const store = buildStore({
        loadStory: vi.fn(async () => {
          await importGate;
          return buildStory();
        }) as any,
      });
      const render = new StoryRender(
        new Channel({}),
        store,
        vi.fn() as any,
        {} as any,
        entry.id,
        'story'
      );

      const preparing = render.prepare();
      await render.teardown();
      openImportGate();

      await expect(preparing).rejects.toThrowError(PREPARE_ABORTED);
      expect(store.cleanupStory).not.toHaveBeenCalled();
    });

    it('unmounts the kept DOM if navigation joins a failing cleanup', async () => {
      const cleanup = vi.fn().mockRejectedValue(new Error('cleanup failed'));
      const unmount = vi.fn();
      const render = new StoryRender(
        new Channel({}),
        buildStore({ cleanupStory: cleanup }),
        () => unmount,
        { showMain: vi.fn(), showError: vi.fn(), showException: vi.fn() },
        entry.id,
        'story',
        { autoplay: true },
        buildStory()
      );
      await render.renderToElement(document.createElement('div'));

      const kept = render.teardown({ keepRenderedDom: true });
      const navigation = render.teardown();
      await expect(kept).rejects.toThrow('cleanup failed');
      await expect(navigation).rejects.toThrow('cleanup failed');
      expect(unmount).toHaveBeenCalledOnce();
    });

    it('unmounts a DOM it kept when a later teardown does not keep it', async () => {
      const teardownCanvas = vi.fn();
      const render = new StoryRender(
        new Channel({}),
        buildStore(),
        vi.fn(async () => teardownCanvas) as any,
        {} as any,
        entry.id,
        'story',
        { autoplay: true },
        buildStory()
      );
      await render.renderToElement({} as any);

      await render.teardown({ keepRenderedDom: true });
      expect(teardownCanvas).not.toHaveBeenCalled();

      await render.teardown();
      await render.teardown();
      expect(teardownCanvas).toHaveBeenCalledOnce();
    });

    it('does not mount again when torn down while it remounts', async () => {
      const [cleanupGate, openCleanupGate] = createGate();
      const store = buildStore({ cleanupStory: vi.fn(() => cleanupGate) as any });
      const renderToScreen = vi.fn();
      const render = new StoryRender(
        new Channel({}),
        store,
        renderToScreen as any,
        {} as any,
        entry.id,
        'story',
        { autoplay: true },
        buildStory()
      );
      await render.renderToElement({} as any);

      const remounting = render.remount();
      const tearingDown = render.teardown();
      openCleanupGate();
      await Promise.all([remounting, tearingDown]);

      expect(renderToScreen).toHaveBeenCalledOnce();
      expect(store.cleanupStory).toHaveBeenCalledOnce();
    });

    it('remounts again after a cleanup failed during the previous remount', async () => {
      const store = buildStore({
        cleanupStory: vi
          .fn()
          .mockRejectedValueOnce(new Error('cleanup failed'))
          .mockResolvedValue(undefined) as any,
      });
      const unmount = vi.fn();
      const renderToScreen = vi.fn(() => unmount);
      const render = new StoryRender(
        new Channel({}),
        store,
        renderToScreen as any,
        {} as any,
        entry.id,
        'story',
        { autoplay: true },
        buildStory()
      );
      await render.renderToElement({} as any);

      await expect(render.remount()).rejects.toThrow('cleanup failed');
      await render.remount();

      expect(renderToScreen).toHaveBeenCalledTimes(2);
      expect(unmount).toHaveBeenCalledOnce();
    });

    it('keeps a failed teardown for good that joined a remount', async () => {
      const [cleanupGate, openCleanupGate] = createGate();
      const store = buildStore({
        cleanupStory: vi.fn(async () => {
          await cleanupGate;
          throw new Error('cleanup failed');
        }) as any,
      });
      const renderToScreen = vi.fn();
      const render = new StoryRender(
        new Channel({}),
        store,
        renderToScreen as any,
        {} as any,
        entry.id,
        'story',
        { autoplay: true },
        buildStory()
      );
      await render.renderToElement({} as any);

      const remounting = render.remount();
      const tearingDown = render.teardown();
      openCleanupGate();
      await expect(remounting).rejects.toThrow('cleanup failed');
      await expect(tearingDown).rejects.toThrow('cleanup failed');
      await expect(render.teardown()).rejects.toThrow('cleanup failed');
      await expect(render.remount()).rejects.toThrow('cleanup failed');

      expect(store.cleanupStory).toHaveBeenCalledOnce();
      expect(renderToScreen).toHaveBeenCalledOnce();
    });

    it('cleans up again when torn down after a remount', async () => {
      const store = buildStore();
      const render = new StoryRender(
        new Channel({}),
        store,
        vi.fn() as any,
        {} as any,
        entry.id,
        'story',
        { autoplay: true },
        buildStory()
      );
      await render.renderToElement({} as any);

      await render.remount();
      await render.teardown();

      expect(store.cleanupStory).toHaveBeenCalledTimes(2);
    });

    it('does not report a remounted render as aborted when its previous cycle finishes late', async () => {
      const [completingGate, openCompletingGate] = createGate();
      const [playGate, openPlayGate] = createGate();
      vi.mocked(waitForAnimations).mockImplementationOnce(() => completingGate);
      const story = buildStory({
        playFunction: vi
          .fn()
          .mockImplementationOnce(async () => {})
          .mockImplementationOnce(() => playGate),
      });
      const channel = new Channel({});
      const emitSpy = vi.spyOn(channel, 'emit');
      const render = new StoryRender(
        channel,
        buildStore(),
        vi.fn() as any,
        {} as any,
        entry.id,
        'story',
        { autoplay: true },
        story
      );

      render.renderToElement({} as any);
      await vi.waitFor(() => expect(render.phase).toBe('completing'));
      const remounted = render.remount();
      await vi.waitFor(() => expect(render.phase).toBe('playing'));
      openCompletingGate();
      await tick();
      openPlayGate();
      await remounted;

      const phases = emitSpy.mock.calls
        .filter(([event]) => event === STORY_RENDER_PHASE_CHANGED)
        .map(([, { newPhase }]) => newPhase);
      expect(phases.slice(phases.lastIndexOf('rendering'))).toEqual([
        'rendering',
        'playing',
        'played',
        'completing',
        'completed',
        'afterEach',
        'finished',
      ]);
    });

    it('reloads the page when tearing down during loading', async () => {
      // Arrange - setup StoryRender and async gate blocking applyLoaders
      const [loaderGate] = createGate();
      const story = buildStory({
        applyLoaders: vi.fn(() => loaderGate as any),
      });
      const store = buildStore();
      const render = new StoryRender(
        new Channel({}),
        store,
        vi.fn() as any,
        {} as any,
        entry.id,
        'story',
        { autoplay: true },
        story
      );

      // Act - render (blocked by loaders), teardown
      render.renderToElement({} as any);
      expect(story.applyLoaders).toHaveBeenCalledOnce();
      expect(render.phase).toBe('loading');
      render.teardown();

      // Assert - window is reloaded
      await vi.waitFor(() => {
        expect(window.location.reload).toHaveBeenCalledOnce();
        expect(store.cleanupStory).toHaveBeenCalledOnce();
      });
    });

    it('reloads the page when tearing down during rendering', async () => {
      // Arrange - setup StoryRender and async gate blocking renderToScreen
      const [renderGate] = createGate();
      const story = buildStory();
      const store = buildStore();
      const renderToScreen = vi.fn(() => renderGate);

      const render = new StoryRender(
        new Channel({}),
        store,
        renderToScreen as any,
        {} as any,
        entry.id,
        'story',
        { autoplay: true },
        story
      );

      // Act - render (blocked by renderToScreen), teardown
      render.renderToElement({} as any);
      await tick(); // go from 'loading' to 'rendering' phase
      expect(renderToScreen).toHaveBeenCalledOnce();
      expect(render.phase).toBe('rendering');
      render.teardown();

      // Assert - window is reloaded
      await vi.waitFor(() => {
        expect(window.location.reload).toHaveBeenCalledOnce();
        expect(store.cleanupStory).toHaveBeenCalledOnce();
      });
    });

    it('reloads the page when tearing down during playing', async () => {
      // Arrange - setup StoryRender and async gate blocking playing
      const [playGate] = createGate();
      const story = buildStory({
        playFunction: vi.fn(() => playGate as any),
      });
      const store = buildStore();

      const render = new StoryRender(
        new Channel({}),
        store,
        vi.fn() as any,
        {} as any,
        entry.id,
        'story',
        { autoplay: true },
        story
      );

      // Act - render (blocked by playFn), teardown
      render.renderToElement({} as any);
      await tick(); // go from 'loading' to 'beforeEach' phase
      await tick(); // go from 'beforeEach' to 'playing' phase
      expect(story.playFunction).toHaveBeenCalledOnce();
      expect(render.phase).toBe('playing');
      render.teardown();

      // Assert - window is reloaded
      await vi.waitFor(() => {
        expect(window.location.reload).toHaveBeenCalledOnce();
        expect(store.cleanupStory).toHaveBeenCalledOnce();
      });
    });

    it('reloads the page when remounting during loading', async () => {
      // Arrange - setup StoryRender and async gate blocking applyLoaders
      const [loaderGate] = createGate();
      const story = buildStory({
        applyLoaders: vi.fn(() => loaderGate as any),
      });
      const store = buildStore();

      const render = new StoryRender(
        new Channel({}),
        store,
        vi.fn() as any,
        {} as any,
        entry.id,
        'story',
        { autoplay: true },
        story
      );

      // Act - render, blocked by loaders
      render.renderToElement({} as any);
      expect(story.applyLoaders).toHaveBeenCalledOnce();
      expect(render.phase).toBe('loading');
      // Act - remount
      render.remount();

      // Assert - window is reloaded
      await vi.waitFor(() => {
        expect(window.location.reload).toHaveBeenCalledOnce();
        expect(store.cleanupStory).toHaveBeenCalledOnce();
      });
    });

    describe('overlapping remounts', () => {
      // Like React's act scopes: teardowns that overlap leave a renderer that no longer mounts.
      const buildFragileRenderer = () => {
        const state = { isMounted: false, isBroken: false, teardownsRunning: 0 };
        const teardownRender = vi.fn(async () => {
          state.teardownsRunning += 1;
          state.isBroken ||= state.teardownsRunning > 1;
          state.isMounted = false;
          await tick();
          state.teardownsRunning -= 1;
        });
        const renderToScreen = vi.fn(async () => {
          state.isMounted = !state.isBroken;
          return teardownRender;
        });
        return { state, teardownRender, renderToScreen };
      };

      it('keeps the story mounted when remounts arrive during a render', async () => {
        vi.mocked(window.location.reload).mockClear();
        const [renderGate, openRenderGate] = createGate();
        const { state, teardownRender, renderToScreen } = buildFragileRenderer();
        const render = new StoryRender(
          new Channel({}),
          buildStore(),
          renderToScreen as any,
          {} as any,
          entry.id,
          'story',
          { autoplay: true },
          buildStory()
        );
        await render.renderToElement({} as any);
        expect(state.isMounted).toBe(true);

        renderToScreen.mockImplementationOnce(async () => {
          await renderGate;
          state.isMounted = !state.isBroken;
          return teardownRender;
        });
        const remounts = [render.remount()];
        await vi.waitFor(() => expect(render.phase).toBe('rendering'));
        teardownRender.mockClear();
        remounts.push(render.remount(), render.remount(), render.remount());
        openRenderGate();
        await Promise.all(remounts);

        expect(window.location.reload).not.toHaveBeenCalled();
        expect(state).toEqual({ isMounted: true, isBroken: false, teardownsRunning: 0 });
        expect(teardownRender).toHaveBeenCalledOnce();
        expect(render.phase).toBe('finished');
      });

      it('keeps the story mounted when remounts wait on the same cleanup', async () => {
        vi.mocked(window.location.reload).mockClear();
        const [cleanupGate, openCleanupGate] = createGate();
        const { state, teardownRender, renderToScreen } = buildFragileRenderer();
        const store = buildStore();
        const render = new StoryRender(
          new Channel({}),
          store,
          renderToScreen as any,
          {} as any,
          entry.id,
          'story',
          { autoplay: true },
          buildStory()
        );
        await render.renderToElement({} as any);
        renderToScreen.mockClear();

        vi.mocked(store.cleanupStory).mockImplementation(() => cleanupGate);
        const emitSpy = vi.spyOn(render.channel, 'emit');
        const remounts = [render.remount(), render.remount()];
        await tick();
        openCleanupGate();
        await Promise.all(remounts);

        const phases = emitSpy.mock.calls
          .filter(([event]) => event === STORY_RENDER_PHASE_CHANGED)
          .map(([, { newPhase }]) => newPhase);
        expect(phases.filter((phase) => phase === 'loading')).toHaveLength(1);

        expect(window.location.reload).not.toHaveBeenCalled();
        expect(state).toEqual({ isMounted: true, isBroken: false, teardownsRunning: 0 });
        expect(teardownRender).toHaveBeenCalledOnce();
        expect(renderToScreen).toHaveBeenCalledOnce();
        expect(render.phase).toBe('finished');
      });

      it('remounts again when a remount arrives after the teardown of the previous one', async () => {
        const { state, teardownRender, renderToScreen } = buildFragileRenderer();
        const render = new StoryRender(
          new Channel({}),
          buildStore(),
          renderToScreen as any,
          {} as any,
          entry.id,
          'story',
          { autoplay: true },
          buildStory()
        );
        await render.renderToElement({} as any);
        renderToScreen.mockClear();

        await render.remount();
        await render.remount();

        expect(teardownRender).toHaveBeenCalledTimes(2);
        expect(renderToScreen).toHaveBeenCalledTimes(2);
        expect(state).toEqual({ isMounted: true, isBroken: false, teardownsRunning: 0 });
      });
    });

    describe('a teardown while a remount tears down', () => {
      const setup = async () => {
        const [cleanupGate, openCleanupGate] = createGate();
        const state = { teardownsRunning: 0, hasOverlapped: false };
        const teardownRender = vi.fn(async () => {
          state.teardownsRunning += 1;
          state.hasOverlapped ||= state.teardownsRunning > 1;
          await tick();
          state.teardownsRunning -= 1;
        });
        const renderToScreen = vi.fn(async () => teardownRender);
        const store = buildStore();
        const story = buildStory();
        const render = new StoryRender(
          new Channel({}),
          store,
          renderToScreen as any,
          {} as any,
          entry.id,
          'story',
          { autoplay: true },
          story
        );
        await render.renderToElement({} as any);
        renderToScreen.mockClear();
        vi.mocked(story.playFunction!).mockClear();
        vi.mocked(store.cleanupStory).mockImplementation(() => cleanupGate);
        return { render, story, state, teardownRender, renderToScreen, openCleanupGate };
      };

      it('leaves the story unmounted, and unmounts it once', async () => {
        const { render, story, state, teardownRender, renderToScreen, openCleanupGate } =
          await setup();

        const remount = render.remount();
        await tick();
        const teardown = render.teardown();
        await tick();
        openCleanupGate();
        await Promise.all([remount, teardown]);
        await tick();

        expect(teardownRender).toHaveBeenCalledOnce();
        expect(state.hasOverlapped).toBe(false);
        expect(renderToScreen).not.toHaveBeenCalled();
        expect(story.playFunction).not.toHaveBeenCalled();
        expect(render.torndown).toBe(true);
      });

      it('leaves the story unmounted when the teardown keeps the rendered DOM', async () => {
        const { render, story, teardownRender, renderToScreen, openCleanupGate } = await setup();

        const remount = render.remount();
        await tick();
        const teardown = render.teardown({ keepRenderedDom: true });
        await tick();
        openCleanupGate();
        await Promise.all([remount, teardown]);
        await tick();

        expect(teardownRender).toHaveBeenCalledOnce();
        expect(renderToScreen).not.toHaveBeenCalled();
        expect(story.playFunction).not.toHaveBeenCalled();
      });
    });
  });
});

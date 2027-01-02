import { FORCE_RE_RENDER } from 'storybook/internal/core-events';
import { type CleanupCallback, isExportStory } from 'storybook/internal/csf';
import {
  MountMustBeDestructuredError,
  ProjectAnnotationsAlreadyAppliedError,
} from 'storybook/internal/preview-errors';
import type {
  Args,
  Canvas,
  ComponentAnnotations,
  ComposeStoryFn,
  ComposedStoryFn,
  LegacyStoryAnnotationsOrFn,
  NamedOrDefaultProjectAnnotations,
  NormalizedProjectAnnotations,
  Parameters,
  PreparedStory,
  ProjectAnnotations,
  RenderContext,
  Renderer,
  Store_CSFExports,
  StoryContext,
  StoryContextWithArgTypes,
  StrictArgTypes,
} from 'storybook/internal/types';

import type { UserEventObject } from 'storybook/test';

import { HooksContext, addons } from '../../../addons.ts';
import {
  isTestEnvironment,
  pauseAnimations,
  waitForAnimations,
} from '../../preview-web/render/animation-utils.ts';
import { ReporterAPI } from '../reporter-api.ts';
import { composeConfigs } from './composeConfigs.ts';
import { composeProjectAnnotationsWithCore } from './composeProjectAnnotationsWithCore.ts';
import { getCsfFactoryAnnotations } from './csf-factory-utils.ts';
import { normalizeComponentAnnotations } from './normalizeComponentAnnotations.ts';
import { normalizeProjectAnnotations } from './normalizeProjectAnnotations.ts';
import { normalizeStory } from './normalizeStory.ts';
import { hideArgTypes } from './hideArgTypes.ts';
import { prepareContext, prepareStory } from './prepareStory.ts';

// TODO we should get to the bottom of the singleton issues caused by dual ESM/CJS modules
declare global {
  var globalProjectAnnotations: NormalizedProjectAnnotations<any>;
  var defaultProjectAnnotations: ProjectAnnotations<any>;
  // Set by @storybook/addon-vitest once its setup file has applied the project annotations.
  var __STORYBOOK_ADDON_VITEST_PROJECT_ANNOTATIONS_APPLIED__: boolean | undefined;
  var __STORYBOOK_SET_PROJECT_ANNOTATIONS_CALLED__: boolean | undefined;
}

export function setDefaultProjectAnnotations<TRenderer extends Renderer = Renderer>(
  _defaultProjectAnnotations: ProjectAnnotations<TRenderer>
) {
  // Use a variable once we figure out the ESM/CJS issues
  globalThis.defaultProjectAnnotations = _defaultProjectAnnotations;
}

const DEFAULT_STORY_TITLE = 'ComposedStory';
const DEFAULT_STORY_NAME = 'Unnamed Story';

export function setProjectAnnotations<TRenderer extends Renderer = Renderer>(
  projectAnnotations:
    | NamedOrDefaultProjectAnnotations<TRenderer>
    | NamedOrDefaultProjectAnnotations<TRenderer>[]
): NormalizedProjectAnnotations<TRenderer> {
  if (globalThis.__STORYBOOK_ADDON_VITEST_PROJECT_ANNOTATIONS_APPLIED__) {
    throw new ProjectAnnotationsAlreadyAppliedError();
  }
  globalThis.__STORYBOOK_SET_PROJECT_ANNOTATIONS_CALLED__ = true;

  const annotations = Array.isArray(projectAnnotations) ? projectAnnotations : [projectAnnotations];
  // Pass the raw annotation modules (which may use `default` and/or named exports, e.g. from
  // `import * as annotations from '.storybook/preview'`) straight through: `composeConfigs` unwraps
  // those, and `composeProjectAnnotationsWithCore` detects the CSF4 marker (set by `definePreview`,
  // which is what e.g. addon-vitest passes here) so core annotations are never applied twice.
  globalThis.globalProjectAnnotations = composeProjectAnnotationsWithCore<TRenderer>([
    globalThis.defaultProjectAnnotations ?? {},
    ...annotations,
  ]);

  return globalThis.globalProjectAnnotations ?? {};
}

const cleanups: CleanupCallback[] = [];

/** For each mounted story context, waits for its pending re-renders and throws the first that failed. */
const settlers = new WeakMap<StoryContext<any>, () => Promise<void>>();

export function composeStory<TRenderer extends Renderer = Renderer, TArgs extends Args = Args>(
  storyAnnotations: LegacyStoryAnnotationsOrFn<TRenderer>,
  componentAnnotations: ComponentAnnotations<TRenderer, TArgs>,
  projectAnnotations?: ProjectAnnotations<TRenderer>,
  defaultConfig?: ProjectAnnotations<TRenderer>,
  exportsName?: string
): ComposedStoryFn<TRenderer, Partial<TArgs>> {
  if (storyAnnotations === undefined) {
    // eslint-disable-next-line local-rules/no-uncategorized-errors
    throw new Error('Expected a story but received undefined.');
  }

  // @TODO: Support auto title

  componentAnnotations.title = componentAnnotations.title ?? DEFAULT_STORY_TITLE;
  const normalizedComponentAnnotations =
    normalizeComponentAnnotations<TRenderer>(componentAnnotations);

  const storyName =
    exportsName || storyAnnotations.storyName || storyAnnotations.name || DEFAULT_STORY_NAME;

  const normalizedStory = normalizeStory<TRenderer>(
    storyName,
    storyAnnotations,
    normalizedComponentAnnotations
  );

  const normalizedProjectAnnotations = normalizeProjectAnnotations<TRenderer>(
    composeConfigs([
      defaultConfig ?? globalThis.globalProjectAnnotations ?? {},
      projectAnnotations ?? {},
    ])
  );

  const story = prepareStory<TRenderer>(
    normalizedStory,
    normalizedComponentAnnotations,
    normalizedProjectAnnotations
  );

  const globals = {
    ...normalizedProjectAnnotations.initialGlobals,
    ...story.storyGlobals,
  };

  const reporting = new ReporterAPI();

  const initializeContext = (extraArgs?: Partial<TArgs>) => {
    const context: StoryContextWithArgTypes<TRenderer> = prepareContext({
      hooks: new HooksContext(),
      globals,
      args: { ...story.initialArgs, ...extraArgs },
      viewMode: 'story',
      reporting,
      loaded: {},
      abortSignal: new AbortController().signal,
      step: (label, play) => story.runStep(label, play, hideArgTypes(context)),
      canvasElement: null!,
      canvas: {} as Canvas,
      userEvent: {} as UserEventObject,
      globalTypes: normalizedProjectAnnotations.globalTypes,
      ...story,
      context: null!,
      mount: null!,
    });

    context.parameters.__isPortableStory = true;

    context.context = context;

    if (story.renderToCanvas) {
      // `hooks` is loosely typed (`unknown`) on the portable story context.
      const hooks = context.hooks as HooksContext<TRenderer>;
      let teardown: CleanupCallback | undefined;

      const render = async (forceRemount: boolean) => {
        // TODO: Consolidate this renderContext with Context in SB 10.0
        // Change renderToCanvas function to only use the context object
        // and to make the renderContext an internal implementation detail
        // wasn't possible so far because showError and showException are not part of the story context (yet)
        const renderTeardown = await story.renderToCanvas?.(
          {
            componentId: story.componentId,
            title: story.title,
            id: story.id,
            name: story.name,
            tags: story.tags,
            showMain: () => {},
            showError: (error): void => {
              throw new Error(`${error.title}\n${error.description}`);
            },
            showException: (error): void => {
              throw error;
            },
            forceRemount,
            storyContext: context,
            storyFn: () => story.unboundStoryFn(context),
            unboundStoryFn: story.unboundStoryFn,
          } as RenderContext<TRenderer>,
          context.canvasElement
        );
        // Like `StoryRender`, keep the teardown of the latest render.
        if (renderTeardown) {
          teardown = renderTeardown;
        }
        // In the browser (PreviewWeb) path, preview-api `useEffect` callbacks registered during
        // render are flushed when `StoryRender` emits `STORY_RENDERED`, whose listener also detaches
        // the hooks context. The portable path never emits that event, so invoke the same listener
        // directly here (after the render resolves, before play + the a11y `afterEach` observe the
        // DOM): it triggers the effects (e.g. `@storybook/addon-themes` setting `data-theme` on
        // `<html>`), clears the current context, and removes the now-stale render listener.
        hooks.renderListener(context.id);
      };

      // One render queue per mounted story context. A preview-api state update made outside a
      // render (a `useState` setter called from `play`, or from an effect during the flush above)
      // emits `FORCE_RE_RENDER`, which `Preview` answers by rendering the story again. Updates that
      // arrive while a render runs are coalesced into one render after it, as `StoryRender` does.
      let queued: { forceRemount: boolean } | undefined;
      let running: Promise<void> | undefined;
      let stopped = false;
      let rerenderError: { error: unknown } | undefined;

      const schedule = (forceRemount: boolean) => {
        queued = { forceRemount: forceRemount || !!queued?.forceRemount };
        running ??= (async () => {
          try {
            // let updates made in the same task join this render
            await Promise.resolve();
            while (queued && !stopped) {
              const next = queued;
              queued = undefined;
              try {
                await render(next.forceRemount);
              } catch (error) {
                rerenderError ??= { error };
              }
            }
          } finally {
            running = undefined;
          }
        })();
        return running;
      };

      // Waits for renders still running, then throws the first one that failed.
      const settle = async () => {
        await running;
        if (rerenderError) {
          const { error } = rerenderError;
          rerenderError = undefined;
          throw error;
        }
      };
      settlers.set(context, settle);

      let subscribed = false;
      const onForceReRender = () => {
        schedule(false);
      };

      context.renderToCanvas = async () => {
        if (!subscribed) {
          subscribed = true;
          const channel = addons.getChannel();
          // Subscribe before the first render, so an update that an effect makes while it is
          // flushed is not lost: it waits in the queue behind that render.
          channel.on(FORCE_RE_RENDER, onForceReRender);
          // Cleanups run in reverse. The hook teardown is registered BEFORE flushing so a throwing
          // effect can't skip it: `clean()` runs the effect destroy fns on the next run/explicit
          // cleanup (mirroring `StoryStore.cleanupStory`), so the applied effects survive through
          // play + the a11y `afterEach` of this run. Queued renders are dropped and a running one is
          // awaited first, so no render of this story writes to the canvas after its cleanup.
          cleanups.push(() => teardown?.());
          cleanups.push(() => hooks.clean());
          cleanups.push(async () => {
            stopped = true;
            queued = undefined;
            channel.removeListener(FORCE_RE_RENDER, onForceReRender);
            await running;
          });
        }
        await schedule(true);
        await settle();
      };
    }

    context.mount = story.mount(context);

    return context;
  };

  let loadedContext: StoryContext<TRenderer> | undefined;

  const play = async (extraContext?: Partial<StoryContext<TRenderer, Partial<TArgs>>>) => {
    const context = initializeContext();
    context.canvasElement ??= globalThis?.document?.body;
    if (loadedContext) {
      context.loaded = loadedContext.loaded;
    }
    Object.assign(context, extraContext);
    return story.playFunction!(hideArgTypes(context));
  };

  const run = (extraContext?: Partial<StoryContext<TRenderer, Partial<TArgs>>>) => {
    const context = initializeContext();
    Object.assign(context, extraContext);
    return runStory(story, context);
  };

  const playFunction = story.playFunction ? play : undefined;

  const composedStory: ComposedStoryFn<TRenderer, Partial<TArgs>> = Object.assign(
    function storyFn(extraArgs?: Partial<TArgs>) {
      const context = initializeContext(extraArgs);
      if (loadedContext) {
        context.loaded = loadedContext.loaded;
      }
      return story.unboundStoryFn(context);
    },
    {
      id: story.id,
      storyName,
      load: async () => {
        // First run any registered cleanup function

        // First run any registered cleanup function
        for (const callback of [...cleanups].reverse()) {
          await callback();
        }
        cleanups.length = 0;

        const context = initializeContext();
        const hookContext = hideArgTypes(context);

        context.loaded = await story.applyLoaders(hookContext);

        cleanups.push(...(await story.applyBeforeEach(hookContext)).filter(Boolean));

        loadedContext = context;
      },
      globals,
      args: story.initialArgs as Partial<TArgs>,
      parameters: story.parameters as Parameters,
      argTypes: story.argTypes as StrictArgTypes<TArgs>,
      play: playFunction!,
      run,
      reporting,
      tags: story.tags,
    }
  );

  return composedStory;
}

const defaultComposeStory: ComposeStoryFn = (story, component, project, exportsName) =>
  composeStory(story, component, project, {}, exportsName);

export function composeStories<TModule extends Store_CSFExports>(
  storiesImport: TModule,
  globalConfig: ProjectAnnotations<Renderer>,
  composeStoryFn: ComposeStoryFn = defaultComposeStory
) {
  const { default: metaExport, __esModule, __namedExportsOrder, ...stories } = storiesImport;
  let meta = metaExport;

  const composedStories = Object.entries(stories).reduce(
    (storiesMap, [exportsName, story]: [string, any]) => {
      const { story: storyAnnotations, meta: componentAnnotations } =
        getCsfFactoryAnnotations(story);
      if (!meta && componentAnnotations) {
        meta = componentAnnotations;
      }

      if (!isExportStory(exportsName, meta)) {
        return storiesMap;
      }
      const result = Object.assign(storiesMap, {
        [exportsName]: composeStoryFn(storyAnnotations, meta, globalConfig, exportsName),
      });
      return result;
    },
    {}
  );

  return composedStories;
}

// TODO At some point this function should live in prepareStory and become the core of StoryRender.render as well.
// Will make a follow up PR for that
async function runStory<TRenderer extends Renderer>(
  story: PreparedStory<TRenderer>,
  context: StoryContext<TRenderer>
) {
  for (const callback of [...cleanups].reverse()) {
    await callback();
  }
  cleanups.length = 0;
  const hookContext = hideArgTypes(context);

  if (!context.canvasElement) {
    const container = document.createElement('div');
    globalThis?.document?.body?.appendChild(container);
    context.canvasElement = container;
    cleanups.push(() => {
      if (globalThis?.document?.body?.contains(container)) {
        globalThis?.document?.body?.removeChild(container);
      }
    });
  }

  context.loaded = await story.applyLoaders(hookContext);

  if (context.abortSignal.aborted) {
    return;
  }

  cleanups.push(...(await story.applyBeforeEach(hookContext)).filter(Boolean));

  const playFunction = story.playFunction;

  const isMountDestructured = story.usesMount;

  if (!isMountDestructured) {
    await context.mount();
  }

  if (context.abortSignal.aborted) {
    return;
  }

  if (playFunction) {
    if (!isMountDestructured) {
      context.mount = async () => {
        throw new MountMustBeDestructuredError({ playFunction: playFunction.toString() });
      };
    }
    await playFunction(hookContext);
  }

  // A state update at the end of `play` re-renders the story; `afterEach` sees that render, and a
  // failed one fails the run.
  await settlers.get(context)?.();

  let cleanUp: CleanupCallback | undefined;
  if (isTestEnvironment()) {
    cleanUp = pauseAnimations();
  } else {
    await waitForAnimations(context.abortSignal);
  }

  try {
    await story.applyAfterEach(hookContext);
  } finally {
    await cleanUp?.();
  }
}

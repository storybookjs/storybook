// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/client-logger';
import {
  CONFIG_ERROR,
  CURRENT_STORY_WAS_SET,
  DOCS_PREPARED,
  DOCS_RENDERED,
  FORCE_REMOUNT,
  FORCE_RE_RENDER,
  GLOBALS_UPDATED,
  NAVIGATE_URL,
  PLAY_FUNCTION_THREW_EXCEPTION,
  PREVIEW_INITIALIZED,
  PREVIEW_KEYDOWN,
  RESET_STORY_ARGS,
  SET_CURRENT_STORY,
  SET_GLOBALS,
  STORY_ARGS_UPDATED,
  STORY_CHANGED,
  STORY_ERRORED,
  STORY_MISSING,
  STORY_PREPARED,
  STORY_RENDERED,
  STORY_RENDER_PHASE_CHANGED,
  STORY_SPECIFIED,
  STORY_THREW_EXCEPTION,
  STORY_UNCHANGED,
  UPDATE_GLOBALS,
  UPDATE_STORY_ARGS,
} from 'storybook/internal/core-events';
import { ArgTypesRemovedFromStoryContextError } from 'storybook/internal/preview-errors';
import type {
  DocgenPayload,
  ModuleImportFn,
  ProjectAnnotations,
  Renderer,
} from 'storybook/internal/types';

import { toMerged } from 'es-toolkit/object';

import { clearRegistry, registerService } from '../../../shared/open-service/service-registry.ts';
import { docgenServiceDef } from '../../../shared/open-service/services/docgen/definition.ts';
import { addons } from '../addons/index.ts';
import type { StoryStore } from '../store/index.ts';
import { PreviewWeb } from './PreviewWeb.tsx';
import { DOCGEN_PERSISTED_ARGS_TIMEOUT_MS } from './PreviewWithSelection.tsx';
import {
  componentOneExports,
  componentTwoExports,
  docsRenderer,
  emitter,
  getProjectAnnotations,
  importFn,
  mockChannel,
  projectAnnotations,
  storyIndex,
  teardownrenderToCanvas,
  unattachedDocsExports,
  waitForEvents,
  waitForQuiescence,
  waitForRender,
  waitForRenderPhase,
} from './PreviewWeb.mockdata.ts';
import { WebView } from './WebView.ts';

const mockStoryIndex = vi.fn(() => storyIndex);

const history = { replaceState: vi.fn() };
let mockFetchResult: any;

// Preview reads `fetch` once when it loads, so stub it before the imports run. Vitest unstubs
// globals before each test, but Preview keeps the function it read.
vi.hoisted(() => {
  vi.stubGlobal('fetch', async () => mockFetchResult);
});

beforeEach(() => {
  vi.stubGlobal('history', history);
  vi.stubGlobal('location', { pathname: 'pathname', search: '?id=*' });
});

vi.mock('storybook/internal/client-logger');
vi.mock('react-dom');
vi.mock('./WebView');

const serializeError = (error: Error) => {
  const { name = 'Error', message = String(error), stack } = error;
  return { name, message, stack };
};

const createGate = (): [Promise<any | undefined>, (_?: any) => void] => {
  let openGate = (_?: any) => {};
  const gate = new Promise<any | undefined>((resolve) => {
    openGate = resolve;
  });
  return [gate, openGate];
};

async function waitForSetCurrentStory() {
  await vi.waitFor(() => {
    expect(mockChannel.emit).toHaveBeenCalledWith(CURRENT_STORY_WAS_SET, expect.anything());
  });
}

async function createAndRenderPreview({
  importFn: inputImportFn = importFn,
  getProjectAnnotations: inputGetProjectAnnotations = getProjectAnnotations,
}: {
  importFn?: ModuleImportFn;
  getProjectAnnotations?: () => ProjectAnnotations<Renderer>;
} = {}) {
  const preview = new PreviewWeb(inputImportFn, inputGetProjectAnnotations);
  await preview.ready();
  await waitForRender();

  return preview;
}

beforeEach(() => {
  location.search = '';
  mockChannel.emit.mockClear();
  emitter.removeAllListeners();
  componentOneExports.default.loaders[0].mockReset().mockImplementation(async () => ({ l: 7 }));
  componentOneExports.a.play.mockReset();
  teardownrenderToCanvas.mockReset();
  projectAnnotations.renderToCanvas.mockReset().mockReturnValue(teardownrenderToCanvas);
  projectAnnotations.render.mockClear();
  projectAnnotations.decorators[0].mockClear();
  docsRenderer.render.mockClear();
  vi.mocked(logger.warn).mockClear();

  vi.mocked(console.error).mockReset();

  mockStoryIndex.mockReset().mockReturnValue(storyIndex);

  addons.setChannel(mockChannel as any);
  mockFetchResult = { status: 200, json: mockStoryIndex, text: () => 'error text' };

  vi.mocked(WebView.prototype).prepareForDocs.mockReturnValue('docs-element' as any);
  vi.mocked(WebView.prototype).prepareForStory.mockReturnValue('story-element' as any);
});

describe('PreviewWeb', () => {
  describe('ready', () => {
    it('shows an error if getProjectAnnotations throws', async () => {
      const err = new Error('meta error');
      const preview = new PreviewWeb(importFn, () => {
        throw err;
      });
      await expect(preview.ready()).rejects.toThrow(err);

      expect(preview.view.showErrorDisplay).toHaveBeenCalled();
      expect(mockChannel.emit).toHaveBeenCalledWith(CONFIG_ERROR, err);
    });

    it('shows an error if the stories.json endpoint 500s', async () => {
      const err = new Error('sort error');
      mockFetchResult = { status: 500, text: async () => err.toString() };

      const preview = new PreviewWeb(importFn, getProjectAnnotations);
      await expect(preview.ready()).rejects.toThrow('sort error');

      expect(preview.view.showErrorDisplay).toHaveBeenCalled();
      expect(mockChannel.emit).toHaveBeenCalledWith(CONFIG_ERROR, expect.any(Error));
    });

    it('sets globals from the URL', async () => {
      location.search = '?id=*&globals=a:c';

      const preview = await createAndRenderPreview();

      // @ts-expect-error Ignore protected property
      expect((preview.storyStoreValue as StoryStore<Renderer>)!.userGlobals.get()).toEqual(
        expect.objectContaining({
          a: 'c',
        })
      );
    });

    it('emits the SET_GLOBALS event', async () => {
      await createAndRenderPreview();

      expect(mockChannel.emit.mock.calls[0][1]).toMatchObject({
        globals: { a: 'b' },
        globalTypes: {},
      });

      expect(mockChannel.emit).toHaveBeenCalledWith(SET_GLOBALS, {
        globals: expect.objectContaining({ a: 'b' }),
        globalTypes: {},
      });
    });

    it('SET_GLOBALS sets globals and types even when undefined', async () => {
      await createAndRenderPreview({
        getProjectAnnotations: () => ({ renderToCanvas: vi.fn() }),
      });

      expect(mockChannel.emit).toHaveBeenCalledWith(SET_GLOBALS, {
        globals: expect.objectContaining({}),
        globalTypes: {},
      });
    });

    it('emits the SET_GLOBALS event from the URL', async () => {
      location.search = '?id=*&globals=a:c';

      await createAndRenderPreview();

      expect(mockChannel.emit).toHaveBeenCalledWith(SET_GLOBALS, {
        globals: expect.objectContaining({ a: 'c' }),
        globalTypes: {},
      });
    });

    it('sets args from the URL', async () => {
      location.search = '?id=component-one--a&args=foo:url';

      const preview = await createAndRenderPreview();

      expect(
        // @ts-expect-error Ignore protected property
        (preview.storyStoreValue as StoryStore<Renderer>)?.args.get('component-one--a')
      ).toEqual({
        foo: 'url',
        one: 1,
      });
    });

    it('prepares story with args from the URL', async () => {
      location.search = '?id=component-one--a&args=foo:url';

      await createAndRenderPreview();

      expect(mockChannel.emit).toHaveBeenCalledWith(
        STORY_PREPARED,
        expect.objectContaining({
          id: 'component-one--a',
          args: { foo: 'url', one: 1 },
        })
      );
    });

    describe('with docgenServer', () => {
      afterEach(() => {
        vi.useRealTimers();
        clearRegistry();
        vi.unstubAllGlobals();
      });

      const createSizeDocgenPayload = (id: string): DocgenPayload => ({
        id,
        name: 'ComponentOne',
        path: './src/ComponentOne.stories.js',
        jsDocTags: {},
        argTypes: {
          size: {
            name: 'size',
            type: { name: 'enum', value: ['small', 'medium', 'large'] },
          },
        },
      });

      const registerMockDocgenService = (
        extractDocgen: (input: { id: string }) => Promise<DocgenPayload | undefined>
      ) =>
        registerService(docgenServiceDef, {
          commands: {
            extractDocgen: {
              handler: async (input, ctx) => {
                const payload = await extractDocgen(input);
                if (payload) {
                  ctx.self.setState((draft) => {
                    draft.components[input.id] = payload;
                  });
                }
                return payload;
              },
            },
          },
        });

      it('applies URL args for props known only to server docgen without mutating story argTypes', async () => {
        vi.stubGlobal('FEATURES', { docgenServer: true });
        const extractDocgen = vi.fn(async ({ id }: { id: string }) => createSizeDocgenPayload(id));
        registerMockDocgenService(extractDocgen);

        location.search = '?id=component-one--a&args=size:large;foo:url';

        const preview = await createAndRenderPreview();

        expect(extractDocgen).toHaveBeenCalledWith({ id: 'component-one' });
        expect(
          // @ts-expect-error Ignore protected property
          (preview.storyStoreValue as StoryStore<Renderer>)?.args.get('component-one--a')
        ).toEqual({
          foo: 'url',
          one: 1,
          size: 'large',
        });
        const storyPreparedCall = mockChannel.emit.mock.calls.find(
          ([event]) => event === STORY_PREPARED
        );
        expect(storyPreparedCall?.[1]).toEqual(
          expect.objectContaining({
            id: 'component-one--a',
            args: { foo: 'url', one: 1, size: 'large' },
          })
        );
        expect(storyPreparedCall?.[1].argTypes).not.toHaveProperty('size');
      });

      it('drops invalid URL arg options against server docgen enum argTypes without explicit options', async () => {
        vi.stubGlobal('FEATURES', { docgenServer: true });
        registerMockDocgenService(async ({ id }) => createSizeDocgenPayload(id));

        location.search = '?id=component-one--a&args=size:huge;foo:url';

        const preview = await createAndRenderPreview();

        expect(
          // @ts-expect-error Ignore protected property
          (preview.storyStoreValue as StoryStore<Renderer>)?.args.get('component-one--a')
        ).toEqual({
          foo: 'url',
          one: 1,
        });
      });

      it('does not query server docgen when the URL has no args parameter', async () => {
        vi.stubGlobal('FEATURES', { docgenServer: true });
        const extractDocgen = vi.fn(async () => undefined);
        registerMockDocgenService(extractDocgen);

        location.search = '?id=component-one--a';

        await createAndRenderPreview();

        expect(extractDocgen).not.toHaveBeenCalled();
      });

      it('does not query server docgen when all URL args already have argTypes', async () => {
        vi.stubGlobal('FEATURES', { docgenServer: true });
        const extractDocgen = vi.fn(async ({ id }: { id: string }) => createSizeDocgenPayload(id));
        registerMockDocgenService(extractDocgen);

        location.search = '?id=component-one--a&args=foo:url';

        const preview = await createAndRenderPreview();

        expect(extractDocgen).not.toHaveBeenCalled();
        expect(
          // @ts-expect-error Ignore protected property
          (preview.storyStoreValue as StoryStore<Renderer>)?.args.get('component-one--a')
        ).toEqual({
          foo: 'url',
          one: 1,
        });
      });

      it('uses cached core/docgen state without invoking extractDocgen', async () => {
        vi.stubGlobal('FEATURES', { docgenServer: true });
        const extractDocgen = vi.fn(async ({ id }: { id: string }) => createSizeDocgenPayload(id));
        const docgenService = registerMockDocgenService(extractDocgen);
        await docgenService.commands.extractDocgen({ id: 'component-one' });
        extractDocgen.mockClear();

        location.search = '?id=component-one--a&args=size:large;foo:url';

        const preview = await createAndRenderPreview();

        expect(extractDocgen).not.toHaveBeenCalled();
        expect(
          // @ts-expect-error Ignore protected property
          (preview.storyStoreValue as StoryStore<Renderer>)?.args.get('component-one--a')
        ).toEqual({
          foo: 'url',
          one: 1,
          size: 'large',
        });
      });

      it('does not block render indefinitely when server docgen extraction hangs', async () => {
        vi.useFakeTimers();
        vi.stubGlobal('FEATURES', { docgenServer: true });
        let rejectExtraction: ((reason?: unknown) => void) | undefined;
        const extractDocgen = vi.fn(
          () =>
            new Promise<DocgenPayload | undefined>((_resolve, reject) => {
              rejectExtraction = reject;
            })
        );
        registerMockDocgenService(extractDocgen);

        location.search = '?id=component-one--a&args=size:large;foo:url';

        const preview = new PreviewWeb(importFn, getProjectAnnotations);
        const readyPromise = preview.ready();

        await vi.waitFor(() => {
          expect(extractDocgen).toHaveBeenCalledWith({ id: 'component-one' });
        });

        await vi.advanceTimersByTimeAsync(DOCGEN_PERSISTED_ARGS_TIMEOUT_MS);
        await readyPromise;

        expect(
          // @ts-expect-error Ignore protected property
          (preview.storyStoreValue as StoryStore<Renderer>)?.args.get('component-one--a')
        ).toEqual({
          foo: 'url',
          one: 1,
        });
        expect(mockChannel.emit).toHaveBeenCalledWith(
          STORY_PREPARED,
          expect.objectContaining({ id: 'component-one--a' })
        );

        // A late rejection after the timeout expires must not surface as an unhandled rejection.
        rejectExtraction?.(new Error('late docgen failure'));
        await Promise.resolve();
      });

      it('discards superseded render when another story is selected while awaiting server docgen', async () => {
        vi.stubGlobal('FEATURES', { docgenServer: true });
        let resolveExtraction: ((payload: DocgenPayload | undefined) => void) | undefined;
        const extractDocgen = vi.fn(
          () =>
            new Promise<DocgenPayload | undefined>((resolve) => {
              resolveExtraction = resolve;
            })
        );
        registerMockDocgenService(extractDocgen);

        location.search = '?id=component-one--a&args=size:large;foo:url';

        const preview = new PreviewWeb(importFn, getProjectAnnotations);
        await vi.waitFor(() => {
          expect(extractDocgen).toHaveBeenCalledWith({ id: 'component-one' });
        });

        emitter.emit(SET_CURRENT_STORY, { storyId: 'component-two--c' });
        await waitForRender();

        resolveExtraction?.(createSizeDocgenPayload('component-one'));
        await preview.ready();
        await waitForQuiescence();

        const preparedStoryIds = mockChannel.emit.mock.calls
          .filter(([event]) => event === STORY_PREPARED)
          .map(([, payload]) => payload.id);
        expect(preparedStoryIds).toEqual(['component-two--c']);
        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_RENDERED, 'component-two--c');
      });

      it('falls back to initialArgs inference when core/docgen is unavailable', async () => {
        vi.stubGlobal('FEATURES', { docgenServer: true });

        location.search = '?id=component-one--a&args=size:large;foo:url';

        const preview = await createAndRenderPreview();

        expect(
          // @ts-expect-error Ignore protected property
          (preview.storyStoreValue as StoryStore<Renderer>)?.args.get('component-one--a')
        ).toEqual({
          foo: 'url',
          one: 1,
        });
      });
    });

    it('calls getProjectAnnotations before the constructor returns', () => {
      const getProjectAnnotationsSpy = vi.fn(getProjectAnnotations);
      new PreviewWeb(importFn, getProjectAnnotationsSpy);

      expect(getProjectAnnotationsSpy).toHaveBeenCalledOnce();
    });

    it('allows async getProjectAnnotations', async () => {
      const preview = new PreviewWeb(importFn, async () => {
        return getProjectAnnotations();
      });
      await preview.ready();

      // @ts-expect-error Ignore protected property
      expect((preview.storyStoreValue as StoryStore<Renderer>)!.userGlobals.get()).toEqual(
        expect.objectContaining({
          a: 'b',
        })
      );
    });
  });

  describe('initial selection', () => {
    it('selects the story specified in the URL', async () => {
      location.search = '?id=component-one--a';

      const preview = await createAndRenderPreview();

      expect(preview.selectionStore.selection).toEqual({
        storyId: 'component-one--a',
        viewMode: 'story',
      });
      expect(history.replaceState).toHaveBeenCalledWith(
        {},
        '',
        'pathname?id=component-one--a&viewMode=story'
      );
    });

    it('emits the STORY_SPECIFIED event', async () => {
      location.search = '?id=component-one--a';

      await createAndRenderPreview();

      expect(mockChannel.emit).toHaveBeenCalledWith(STORY_SPECIFIED, {
        storyId: 'component-one--a',
        viewMode: 'story',
      });
    });

    it('emits the CURRENT_STORY_WAS_SET event', async () => {
      location.search = '?id=component-one--a';

      await createAndRenderPreview();

      expect(mockChannel.emit).toHaveBeenCalledWith(CURRENT_STORY_WAS_SET, {
        storyId: 'component-one--a',
        viewMode: 'story',
      });
    });

    describe('when the first entry is a docs entry', () => {
      it('emits the STORY_SPECIFIED event with viewMode=docs', async () => {
        location.search = '?id=*';
        await createAndRenderPreview();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_SPECIFIED, {
          storyId: 'component-one--docs',
          viewMode: 'docs',
        });
      });
    });

    describe('if the story specified does not exist', () => {
      it('renders a loading error', async () => {
        location.search = '?id=random';

        const preview = await createAndRenderPreview();

        expect(preview.view.showErrorDisplay).toHaveBeenCalled();
        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_MISSING, 'random');
      });

      it('tries again with a specifier if CSF file changes', async () => {
        location.search = '?id=component-one--missing';

        const preview = await createAndRenderPreview();

        expect(preview.view.showErrorDisplay).toHaveBeenCalled();
        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_MISSING, 'component-one--missing');

        mockChannel.emit.mockClear();
        const newComponentOneExports = toMerged(componentOneExports, {
          d: { args: { foo: 'd' }, play: vi.fn() },
        });
        const newImportFn = vi.fn(async (path) => {
          return path === './src/ComponentOne.stories.js'
            ? newComponentOneExports
            : componentTwoExports;
        });
        preview.onStoriesChanged({
          importFn: newImportFn,
          storyIndex: {
            v: 5,
            entries: {
              ...storyIndex.entries,
              'component-one--missing': {
                type: 'story',
                subtype: 'story',
                id: 'component-one--missing',
                title: 'Component One',
                name: 'D',
                importPath: './src/ComponentOne.stories.js',
              },
            },
          },
        });
        await waitForRender();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_SPECIFIED, {
          storyId: 'component-one--missing',
          viewMode: 'story',
        });
      });

      describe('after selection changes', () => {
        beforeEach(() => {
          vi.useFakeTimers();
        });
        afterEach(() => {
          vi.useRealTimers();
        });

        it('DOES NOT try again if CSF file changes', async () => {
          location.search = '?id=component-one--missing';

          const preview = await createAndRenderPreview();

          expect(preview.view.showErrorDisplay).toHaveBeenCalled();
          expect(mockChannel.emit).toHaveBeenCalledWith(STORY_MISSING, 'component-one--missing');

          emitter.emit(SET_CURRENT_STORY, {
            storyId: 'component-one--b',
            viewMode: 'story',
          });
          await waitForSetCurrentStory();

          const newComponentOneExports = toMerged(componentOneExports, {
            d: { args: { foo: 'd' }, play: vi.fn() },
          });
          const newImportFn = vi.fn(async (path) => {
            return path === './src/ComponentOne.stories.js'
              ? newComponentOneExports
              : componentTwoExports;
          });

          preview.onStoriesChanged({
            importFn: newImportFn,
            storyIndex: {
              v: 5,
              entries: {
                ...storyIndex.entries,
                'component-one--missing': {
                  type: 'story',
                  subtype: 'story',
                  id: 'component-one--missing',
                  title: 'Component One',
                  name: 'D',
                  importPath: './src/ComponentOne.stories.js',
                },
              },
            },
          });
          expect(mockChannel.emit).not.toHaveBeenCalledWith(STORY_SPECIFIED, {
            storyId: 'component-one--missing',
            viewMode: 'story',
          });
        });
      });
    });

    it('renders missing if no selection', async () => {
      const preview = await createAndRenderPreview();

      expect(preview.view.showNoPreview).toHaveBeenCalled();
      expect(mockChannel.emit).toHaveBeenCalledWith(STORY_MISSING);
    });

    describe('story entries', () => {
      it('calls view.prepareForStory', async () => {
        location.search = '?id=component-one--a';

        const preview = await createAndRenderPreview();

        expect(preview.view.prepareForStory).toHaveBeenCalledWith(
          expect.objectContaining({
            id: 'component-one--a',
          }),
          { scrollReset: true }
        );
      });

      it('emits STORY_PREPARED', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_PREPARED, {
          id: 'component-one--a',
          parameters: {
            __isArgsStory: false,
            docs: expect.any(Object),
            backgrounds: expect.any(Object),
            fileName: './src/ComponentOne.stories.js',
            throwPlayFunctionExceptions: false,
          },
          initialArgs: { foo: 'a', one: 1 },
          argTypes: {
            foo: { name: 'foo', type: { name: 'string' } },
            one: { name: 'one', type: { name: 'string' }, mapping: { 1: 'mapped-1' } },
          },
          args: { foo: 'a', one: 1 },
        });
      });

      it('emits GLOBALS_UPDATED with initial global values', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        await waitForEvents([GLOBALS_UPDATED]);
        expect(mockChannel.emit).toHaveBeenCalledWith(GLOBALS_UPDATED, {
          initialGlobals: expect.objectContaining({ a: 'b' }),
          userGlobals: expect.objectContaining({ a: 'b' }),
          storyGlobals: expect.objectContaining({}),
          globals: expect.objectContaining({ a: 'b' }),
        });
      });

      describe('if the story sets globals', () => {
        it('emits GLOBALS_UPDATED with overridden storyGlobals', async () => {
          location.search = '?id=component-one--a';
          const newImportFn = vi.fn(async (path) => {
            if (path === './src/ComponentOne.stories.js') {
              return {
                ...componentOneExports,
                a: { ...componentOneExports.a, globals: { a: 'c' } },
              };
            }
            return importFn(path);
          });
          await createAndRenderPreview({ importFn: newImportFn });

          await waitForEvents([GLOBALS_UPDATED]);
          expect(mockChannel.emit).toHaveBeenCalledWith(GLOBALS_UPDATED, {
            initialGlobals: expect.objectContaining({ a: 'b' }),
            userGlobals: expect.objectContaining({ a: 'b' }),
            storyGlobals: expect.objectContaining({ a: 'c' }),
            globals: expect.objectContaining({ a: 'c' }),
          });
        });
      });

      it('applies loaders with story context', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        expect(componentOneExports.default.loaders[0]).toHaveBeenCalledWith(
          expect.objectContaining({
            id: 'component-one--a',
            parameters: {
              __isArgsStory: false,
              docs: expect.any(Object),
              backgrounds: expect.any(Object),
              fileName: './src/ComponentOne.stories.js',
              throwPlayFunctionExceptions: false,
            },
            initialArgs: { foo: 'a', one: 1 },
            args: { foo: 'a', one: 'mapped-1' },
          })
        );
        const loaderContext = componentOneExports.default.loaders[0].mock.calls[0][0];
        expect(() => loaderContext.argTypes).toThrow(ArgTypesRemovedFromStoryContextError);
      });

      it('passes loaded context to renderToCanvas', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
          expect.objectContaining({
            forceRemount: true,
            storyContext: expect.objectContaining({
              id: 'component-one--a',
              parameters: expect.objectContaining({
                __isArgsStory: false,
                docs: expect.any(Object),
                fileName: './src/ComponentOne.stories.js',
              }),
              globals: expect.objectContaining({ a: 'b' }),
              initialArgs: { foo: 'a', one: 1 },
              argTypes: {
                foo: { name: 'foo', type: { name: 'string' } },
                one: { name: 'one', type: { name: 'string' }, mapping: { 1: 'mapped-1' } },
              },
              args: { foo: 'a', one: 'mapped-1' },
              loaded: { l: 7 },
            }),
          }),
          'story-element'
        );
      });

      it('renders exception if a loader throws', async () => {
        const error = new Error('error');
        componentOneExports.default.loaders[0].mockImplementationOnce(() => {
          throw error;
        });

        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_THREW_EXCEPTION, serializeError(error));
        expect(preview.view.showErrorDisplay).toHaveBeenCalledWith(error);
      });

      it('renders exception if renderToCanvas throws', async () => {
        const error = new Error('error');
        projectAnnotations.renderToCanvas.mockImplementation(() => {
          throw error;
        });

        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_THREW_EXCEPTION, serializeError(error));
        expect(preview.view.showErrorDisplay).toHaveBeenCalledWith(error);
      });

      it('renders helpful message if renderToCanvas is undefined', async () => {
        location.search = '?id=component-one--a';

        getProjectAnnotations.mockReturnValueOnce({
          ...projectAnnotations,
          renderToCanvas: undefined,
        });
        const preview = new PreviewWeb(importFn, getProjectAnnotations);
        await expect(preview.ready()).rejects.toThrow();

        expect(preview.view.showErrorDisplay).toHaveBeenCalled();
        expect(vi.mocked(preview.view.showErrorDisplay).mock.calls[0][0]).toMatchInlineSnapshot(`
          [SB_PREVIEW_API_0004 (MissingRenderToCanvasError): Expected your framework's preset to export a \`renderToCanvas\` field.

          Perhaps it needs to be upgraded for Storybook 7.0?

          More info: https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#mainjs-framework-field
          ]
        `);
      });

      describe('when `throwPlayFunctionExceptions` is set to false', () => {
        it('emits but does not render exception if the play function throws', async () => {
          const error = new Error('error');
          componentOneExports.a.play.mockImplementationOnce(() => {
            throw error;
          });

          getProjectAnnotations.mockReturnValueOnce({
            ...projectAnnotations,
            parameters: {
              ...projectAnnotations.parameters,
              throwPlayFunctionExceptions: false,
            },
          });

          location.search = '?id=component-one--a';
          const preview = await createAndRenderPreview();

          expect(mockChannel.emit).toHaveBeenCalledWith(
            PLAY_FUNCTION_THREW_EXCEPTION,
            serializeError(error)
          );
          expect(preview.view.showErrorDisplay).not.toHaveBeenCalled();
          expect(mockChannel.emit).not.toHaveBeenCalledWith(
            STORY_THREW_EXCEPTION,
            serializeError(error)
          );
        });
      });

      describe('when `throwPlayFunctionExceptions` is set to true', () => {
        it('emits AND renders exception if the play function throws', async () => {
          const error = new Error('error');
          componentOneExports.a.play.mockImplementationOnce(() => {
            throw error;
          });

          getProjectAnnotations.mockReturnValueOnce({
            ...projectAnnotations,
            parameters: {
              ...projectAnnotations.parameters,
              throwPlayFunctionExceptions: true,
            },
          });

          location.search = '?id=component-one--a';
          const preview = await createAndRenderPreview();

          expect(mockChannel.emit).toHaveBeenCalledWith(
            PLAY_FUNCTION_THREW_EXCEPTION,
            serializeError(error)
          );
          expect(preview.view.showErrorDisplay).toHaveBeenCalled();
          expect(mockChannel.emit).toHaveBeenCalledWith(
            STORY_THREW_EXCEPTION,
            serializeError(error)
          );
        });
      });

      it('renders exception if the story calls showException', async () => {
        const error = new Error('error');
        projectAnnotations.renderToCanvas.mockImplementation((context) =>
          context.showException(error)
        );

        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_THREW_EXCEPTION, serializeError(error));
        expect(preview.view.showErrorDisplay).toHaveBeenCalledWith(error);
      });

      it('renders error if the story calls showError', async () => {
        const error = { title: 'title', description: 'description' };
        projectAnnotations.renderToCanvas.mockImplementation((context) => context.showError(error));

        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_ERRORED, error);
        expect(preview.view.showErrorDisplay).toHaveBeenCalledWith({
          message: error.title,
          stack: error.description,
        });
      });

      it('executes playFunction', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        expect(componentOneExports.a.play).toHaveBeenCalled();
      });

      it('emits STORY_RENDERED', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_RENDERED, 'component-one--a');
      });
    });

    describe('CSF docs entries', () => {
      it('emits DOCS_PREPARED', async () => {
        location.search = '?id=component-one--docs';
        await createAndRenderPreview();

        expect(mockChannel.emit).toHaveBeenCalledWith(DOCS_PREPARED, {
          id: 'component-one--docs',
          parameters: expect.objectContaining({
            docs: expect.any(Object),
            fileName: './src/ComponentOne.stories.js',
          }),
        });
      });

      it('always renders in docs viewMode', async () => {
        location.search = '?id=component-one--docs';
        await createAndRenderPreview();

        expect(mockChannel.emit).toHaveBeenCalledWith(DOCS_RENDERED, 'component-one--docs');
      });

      it('calls view.prepareForDocs', async () => {
        location.search = '?id=component-one--docs&viewMode=docs';
        const preview = await createAndRenderPreview();

        expect(preview.view.prepareForDocs).toHaveBeenCalled();
      });

      it('renders with docs parameters from the first story', async () => {
        location.search = '?id=component-one--docs&viewMode=docs';
        await createAndRenderPreview();

        expect(docsRenderer.render).toHaveBeenCalledWith(
          expect.any(Object),
          expect.objectContaining({
            page: componentOneExports.default.parameters.docs.page,
            renderer: projectAnnotations.parameters.docs.renderer,
          }),
          'docs-element'
        );
      });

      it('loads imports of the docs entry', async () => {
        location.search = '?id=component-one--docs&viewMode=docs';
        await createAndRenderPreview();

        expect(importFn).toHaveBeenCalledWith('./src/ExtraComponentOne.stories.js');
      });

      it('renders with componentStories loaded from the attached CSF file', async () => {
        location.search = '?id=component-one--docs&viewMode=docs';
        await createAndRenderPreview();

        const context = docsRenderer.render.mock.calls[0][0];

        expect(context.componentStories().map((s: any) => s.id)).toEqual([
          'component-one--a',
          'component-one--b',
          'component-one--e',
        ]);
      });

      it('emits DOCS_RENDERED', async () => {
        location.search = '?id=component-one--docs&viewMode=docs';

        await createAndRenderPreview();

        expect(mockChannel.emit).toHaveBeenCalledWith(DOCS_RENDERED, 'component-one--docs');
      });
    });

    describe('MDX docs entries', () => {
      it('always renders in docs viewMode', async () => {
        location.search = '?id=introduction--docs';
        await createAndRenderPreview();

        expect(mockChannel.emit).toHaveBeenCalledWith(DOCS_RENDERED, 'introduction--docs');
      });

      it('emits DOCS_PREPARED', async () => {
        location.search = '?id=introduction--docs';
        await createAndRenderPreview();

        expect(mockChannel.emit).toHaveBeenCalledWith(DOCS_PREPARED, {
          id: 'introduction--docs',
          parameters: expect.objectContaining({
            docs: expect.any(Object),
          }),
        });
      });

      describe('attached', () => {
        it('emits DOCS_PREPARED with component parameters', async () => {
          location.search = '?id=component-one--attached-docs';
          await createAndRenderPreview();

          expect(mockChannel.emit).toHaveBeenCalledWith(DOCS_PREPARED, {
            id: 'component-one--attached-docs',
            parameters: expect.objectContaining({
              docs: expect.any(Object),
              fileName: './src/ComponentOne.stories.js',
            }),
          });
        });
      });

      it('calls view.prepareForDocs', async () => {
        location.search = '?id=component-one--docs&viewMode=docs';
        const preview = await createAndRenderPreview();

        expect(preview.view.prepareForDocs).toHaveBeenCalled();
      });

      it('renders with the generated docs parameters', async () => {
        location.search = '?id=introduction--docs&viewMode=docs';
        await createAndRenderPreview();

        expect(docsRenderer.render).toHaveBeenCalledWith(
          expect.any(Object),
          expect.objectContaining({
            page: unattachedDocsExports.default,
            renderer: projectAnnotations.parameters.docs.renderer,
          }),
          'docs-element'
        );
      });

      it('loads imports of the docs entry', async () => {
        location.search = '?id=introduction--docs';
        await createAndRenderPreview();

        expect(importFn).toHaveBeenCalledWith('./src/ComponentTwo.stories.js');
      });

      it('emits DOCS_RENDERED', async () => {
        location.search = '?id=component-one--docs&viewMode=docs';

        await createAndRenderPreview();

        expect(mockChannel.emit).toHaveBeenCalledWith(DOCS_RENDERED, 'component-one--docs');
      });
    });
  });

  describe('onUpdateGlobals', () => {
    beforeEach(() => {
      mockChannel.emit.mockClear();
      projectAnnotations.renderToCanvas.mockClear();
    });

    it('emits GLOBALS_UPDATED', async () => {
      location.search = '?id=component-one--a';
      await createAndRenderPreview();

      emitter.emit(UPDATE_GLOBALS, { globals: { a: 'c' } });

      await waitForEvents([GLOBALS_UPDATED]);
      expect(mockChannel.emit).toHaveBeenCalledWith(GLOBALS_UPDATED, {
        initialGlobals: expect.objectContaining({ a: 'b' }),
        userGlobals: expect.objectContaining({ a: 'c' }),
        storyGlobals: expect.objectContaining({}),
        globals: expect.objectContaining({ a: 'c' }),
      });
    });

    describe('if the story sets globals', () => {
      const newImportFn = vi.fn(async (path) => {
        if (path === './src/ComponentOne.stories.js') {
          return {
            ...componentOneExports,
            a: { ...componentOneExports.a, globals: { a: 'c' } },
          };
        }
        return importFn(path);
      });

      const newGetProjectAnnotations = vi.fn(
        () => ({ ...projectAnnotations, initialGlobals: { a: 'b', c: 'd' } }) as any
      );

      it('allows changes to globals the story did not set', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview({
          importFn: newImportFn,
          getProjectAnnotations: newGetProjectAnnotations,
        });

        mockChannel.emit.mockClear();
        emitter.emit(UPDATE_GLOBALS, { globals: { c: 'e' } });

        await waitForEvents([GLOBALS_UPDATED]);
        expect(mockChannel.emit).toHaveBeenCalledWith(GLOBALS_UPDATED, {
          initialGlobals: expect.objectContaining({ a: 'b', c: 'd' }),
          userGlobals: expect.objectContaining({ a: 'b', c: 'e' }),
          storyGlobals: expect.objectContaining({ a: 'c' }),
          globals: expect.objectContaining({ a: 'c', c: 'e' }),
        });
      });

      it('does not allow changes to globals the story sets', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview({
          importFn: newImportFn,
          getProjectAnnotations: newGetProjectAnnotations,
        });

        mockChannel.emit.mockClear();
        emitter.emit(UPDATE_GLOBALS, { globals: { a: 'e' } });

        await waitForEvents([GLOBALS_UPDATED]);
        expect(mockChannel.emit).toHaveBeenCalledWith(GLOBALS_UPDATED, {
          initialGlobals: expect.objectContaining({ a: 'b', c: 'd' }),
          userGlobals: expect.objectContaining({ a: 'e', c: 'd' }),
          storyGlobals: expect.objectContaining({ a: 'c' }),
          globals: expect.objectContaining({ a: 'c', c: 'd' }),
        });
      });
    });

    it('doet not allow new globals on the store', async () => {
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();

      emitter.emit(UPDATE_GLOBALS, { globals: { foo: 'bar' } });

      // @ts-expect-error Ignore protected property
      expect((preview.storyStoreValue as StoryStore<Renderer>)!.userGlobals.get()).toEqual(
        expect.objectContaining({
          a: 'b',
        })
      );
    });

    it('passes globals in context to renderToCanvas', async () => {
      location.search = '?id=component-one--a';
      await createAndRenderPreview();

      mockChannel.emit.mockClear();
      projectAnnotations.renderToCanvas.mockClear();
      emitter.emit(UPDATE_GLOBALS, { globals: { a: 'd' } });
      await waitForRender();

      expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
        expect.objectContaining({
          forceRemount: false,
          storyContext: expect.objectContaining({
            globals: expect.objectContaining({ a: 'd' }),
          }),
        }),
        'story-element'
      );
    });

    it('emits STORY_RENDERED', async () => {
      location.search = '?id=component-one--a';
      await createAndRenderPreview();

      mockChannel.emit.mockClear();
      emitter.emit(UPDATE_GLOBALS, { globals: { a: 'c' } });
      await waitForRender();

      expect(mockChannel.emit).toHaveBeenCalledWith(STORY_RENDERED, 'component-one--a');
    });

    it('remounts a story that mounts inside its play function', async () => {
      const played = vi.fn();
      const play = async ({ mount }: any) => {
        await mount();
        played();
      };
      location.search = '?id=component-one--a';
      await createAndRenderPreview({
        importFn: async (path) =>
          path === './src/ComponentOne.stories.js'
            ? { ...componentOneExports, a: { ...componentOneExports.a, play } }
            : importFn(path),
      });

      mockChannel.emit.mockClear();
      projectAnnotations.renderToCanvas.mockClear();
      played.mockClear();
      emitter.emit(UPDATE_GLOBALS, { globals: { a: 'd' } });
      await waitForRender();

      expect(played).toHaveBeenCalledOnce();
      expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
        expect.objectContaining({
          forceRemount: true,
          storyContext: expect.objectContaining({ globals: expect.objectContaining({ a: 'd' }) }),
        }),
        'story-element'
      );
    });

    describe('with a play function that mounts', () => {
      const renderPlayingStory = async (
        afterMount: () => unknown,
        {
          beforeEach = async () => {},
          globals = {},
        }: { beforeEach?: () => Promise<any>; globals?: {} } = {}
      ) => {
        const reload = vi.fn();
        vi.stubGlobal('location', { search: '?id=component-one--a', reload });
        const played = vi.fn();
        const play = async ({ mount }: any) => {
          played();
          await mount();
          await afterMount();
        };
        const preview = new PreviewWeb(
          async (path) =>
            path === './src/ComponentOne.stories.js'
              ? {
                  ...componentOneExports,
                  a: { ...componentOneExports.a, play, globals, beforeEach },
                }
              : importFn(path),
          getProjectAnnotations
        );
        await preview.ready();
        return { preview, played, reload };
      };
      const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

      it('plays once when the play function sets a global and sets it back', async () => {
        const { played, reload } = await renderPlayingStory(async () => {
          emitter.emit(UPDATE_GLOBALS, { globals: { a: 'd' } });
          await wait(20);
          emitter.emit(UPDATE_GLOBALS, { globals: { a: 'b' } });
          await wait(20);
        });
        await wait(100);

        expect(played).toHaveBeenCalledOnce();
        expect(reload).not.toHaveBeenCalled();
      });

      it('does not remount for an equal object', async () => {
        const { preview, played } = await renderPlayingStory(() => {});
        await wait(20);
        await preview.onUpdateGlobals({ globals: { a: { value: 'dark' } } });
        await preview.onUpdateGlobals({ globals: { a: { value: 'dark' } } });

        expect(played).toHaveBeenCalledTimes(2);
      });

      it('does not remount for a global that the story overrides', async () => {
        const { preview, played } = await renderPlayingStory(() => {}, { globals: { a: 'c' } });
        await wait(20);
        await preview.onUpdateGlobals({ globals: { a: 'd' } });

        expect(played).toHaveBeenCalledOnce();
      });

      it('remounts once for changes while the story is cleaned up', async () => {
        const [gate, openGate] = createGate();
        const { played } = await renderPlayingStory(() => {}, {
          beforeEach: async () => () => gate,
        });
        await wait(20);
        emitter.emit(UPDATE_GLOBALS, { globals: { a: 'd' } });
        emitter.emit(UPDATE_GLOBALS, { globals: { a: 'e' } });
        openGate();
        await wait(100);

        const loadingPhases = mockChannel.emit.mock.calls.filter(
          ([event, payload]) =>
            event === STORY_RENDER_PHASE_CHANGED && payload.newPhase === 'loading'
        );
        expect(loadingPhases).toHaveLength(2);
        expect(played).toHaveBeenCalledTimes(2);
        expect(projectAnnotations.renderToCanvas).toHaveBeenLastCalledWith(
          expect.objectContaining({
            storyContext: expect.objectContaining({ globals: expect.objectContaining({ a: 'e' }) }),
          }),
          'story-element'
        );
      });

      it('remounts for a change after a running play function was replaced', async () => {
        const [playGate, openPlayGate] = createGate();
        const [loadGate, openLoadGate] = createGate();
        const afterMount = vi.fn().mockReturnValueOnce(playGate);
        const beforeEach = vi.fn().mockResolvedValueOnce(undefined).mockReturnValueOnce(loadGate);
        const { preview, played } = await renderPlayingStory(afterMount, { beforeEach });
        await vi.waitFor(() => expect(afterMount).toHaveBeenCalled());

        // Same call as the remount button, minus the reload for a play function that ignores aborts.
        const [render] = (preview as any).storyRenders;
        render.cancelRender();
        render.render({ forceRemount: true });
        await vi.waitFor(() => expect(beforeEach).toHaveBeenCalledTimes(2));
        emitter.emit(UPDATE_GLOBALS, { globals: { a: 'd' } });
        openLoadGate();
        await wait(100);

        expect(played).toHaveBeenCalledTimes(3);
        openPlayGate();
      });

      it('remounts with the last globals once a pending render finishes', async () => {
        const [gate, openGate] = createGate();
        const beforeEach = vi.fn(() => gate);
        const { played, reload } = await renderPlayingStory(() => {}, {
          beforeEach,
        });
        await vi.waitFor(() => expect(beforeEach).toHaveBeenCalled());
        emitter.emit(UPDATE_GLOBALS, { globals: { a: 'd' } });
        emitter.emit(UPDATE_GLOBALS, { globals: { a: 'e' } });
        await wait(20);
        openGate();
        await wait(100);

        expect(played).toHaveBeenCalledTimes(2);
        expect(reload).not.toHaveBeenCalled();
        expect(projectAnnotations.renderToCanvas).toHaveBeenLastCalledWith(
          expect.objectContaining({
            storyContext: expect.objectContaining({ globals: expect.objectContaining({ a: 'e' }) }),
          }),
          'story-element'
        );
      });
    });

    describe('with a play function that mounts in docs', () => {
      const renderDocsStory = async (afterMount: () => unknown) => {
        const played = vi.fn();
        const play = async ({ mount }: any) => {
          played();
          await mount();
          await afterMount();
        };
        location.search = '?id=component-one--docs&viewMode=docs';
        const preview = await createAndRenderPreview({
          importFn: async (path) =>
            path === './src/ComponentOne.stories.js'
              ? { ...componentOneExports, a: { ...componentOneExports.a, play } }
              : importFn(path),
        });
        const context = docsRenderer.render.mock.calls[0][0];
        context.renderStoryToElement(
          context.storyById('component-one--a'),
          'inline-element' as any,
          { showMain: vi.fn(), showError: vi.fn(), showException: vi.fn() },
          { autoplay: true, forceInitialArgs: false }
        );
        await vi.waitFor(() => expect(projectAnnotations.renderToCanvas).toHaveBeenCalled());
        return { preview, played };
      };
      const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

      it('remounts for a change during play once play ends', async () => {
        const [gate, openGate] = createGate();
        const { preview, played } = await renderDocsStory(() => gate);
        await preview.onUpdateGlobals({ globals: { a: 'd' } });
        expect(played).toHaveBeenCalledOnce();

        openGate();
        await wait(100);

        expect(played).toHaveBeenCalledTimes(2);
        expect(projectAnnotations.renderToCanvas).toHaveBeenLastCalledWith(
          expect.objectContaining({
            storyContext: expect.objectContaining({ globals: expect.objectContaining({ a: 'd' }) }),
          }),
          'inline-element'
        );
      });

      it('remounts once play ends when another re-render finished first', async () => {
        const [gate, openGate] = createGate();
        const { preview, played } = await renderDocsStory(() => gate);
        await preview.onUpdateGlobals({ globals: { a: 'd' } });
        emitter.emit(FORCE_RE_RENDER);
        await wait(50);
        expect(played).toHaveBeenCalledOnce();

        openGate();
        await wait(100);

        expect(played).toHaveBeenCalledTimes(2);
      });

      it('does not wait for play before it re-renders the page', async () => {
        const [gate, openGate] = createGate();
        const afterMount = vi.fn().mockResolvedValueOnce(undefined).mockReturnValue(gate);
        const { preview, played } = await renderDocsStory(afterMount);
        await wait(50);
        docsRenderer.render.mockClear();

        await preview.onUpdateGlobals({ globals: { a: 'd' } });

        expect(docsRenderer.render).toHaveBeenCalledOnce();
        openGate();
        await wait(50);
        expect(played).toHaveBeenCalledTimes(2);
      });
    });

    describe('in docs mode', () => {
      it.each(['component-one--docs', 'introduction--docs'])(
        'shows %s again once it renders after an error',
        async (id) => {
          location.search = `?id=${id}&viewMode=docs`;
          const preview = await createAndRenderPreview();
          docsRenderer.render.mockRejectedValueOnce(new Error('docs render failed'));
          await preview.onUpdateGlobals({ globals: { a: 'd' } });
          expect(preview.view.showErrorDisplay).toHaveBeenCalled();
          vi.mocked(preview.view.showMain).mockClear();

          await preview.onUpdateGlobals({ globals: { a: 'e' } });

          expect(preview.view.showMain).toHaveBeenCalledOnce();
        }
      );

      it('re-renders the docs container', async () => {
        location.search = '?id=component-one--docs&viewMode=docs';

        await createAndRenderPreview();

        mockChannel.emit.mockClear();
        docsRenderer.render.mockClear();
        emitter.emit(UPDATE_GLOBALS, { globals: { a: 'd' } });
        await waitForEvents([DOCS_RENDERED]);

        expect(docsRenderer.render).toHaveBeenCalled();
      });

      it('waits for inline stories to rerender before rerendering the docs container', async () => {
        location.search = '?id=component-one--docs&viewMode=docs';
        const preview = await createAndRenderPreview();
        const [inlineStoryRerender, finishInlineStoryRerender] = createGate();
        const rerenderInlineStory = vi.fn(() => inlineStoryRerender);
        preview.storyRenders.push({
          rerender: rerenderInlineStory,
        } as unknown as (typeof preview.storyRenders)[number]);
        const rerenderDocs = vi.spyOn(preview.currentRender!, 'rerender');

        const updateGlobals = preview.onUpdateGlobals({ globals: { a: 'd' } });
        await vi.waitFor(() => expect(rerenderInlineStory).toHaveBeenCalled());

        expect(rerenderDocs).not.toHaveBeenCalled();

        finishInlineStoryRerender();
        await updateGlobals;

        expect(rerenderDocs).toHaveBeenCalledOnce();
      });
    });
  });

  describe('onUpdateArgs', () => {
    beforeEach(() => {
      mockChannel.emit.mockClear();
      projectAnnotations.renderToCanvas.mockClear();
    });

    it('emits STORY_ARGS_UPDATED', async () => {
      location.search = '?id=component-one--a';
      await createAndRenderPreview();

      emitter.emit(UPDATE_STORY_ARGS, {
        storyId: 'component-one--a',
        updatedArgs: { new: 'arg', one: 1 },
      });

      await waitForEvents([STORY_ARGS_UPDATED]);
      expect(mockChannel.emit).toHaveBeenCalledWith(STORY_ARGS_UPDATED, {
        storyId: 'component-one--a',
        args: { foo: 'a', new: 'arg', one: 1 },
      });
    });

    it('sets new args on the store', async () => {
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();

      emitter.emit(UPDATE_STORY_ARGS, {
        storyId: 'component-one--a',
        updatedArgs: { new: 'arg' },
      });

      expect(
        // @ts-expect-error Ignore protected property
        (preview.storyStoreValue as StoryStore<Renderer> as StoryStore<Renderer>)?.args.get(
          'component-one--a'
        )
      ).toEqual({
        foo: 'a',
        new: 'arg',
        one: 1,
      });
    });

    it('passes new args in context to renderToCanvas', async () => {
      location.search = '?id=component-one--a';
      await createAndRenderPreview();

      mockChannel.emit.mockClear();
      projectAnnotations.renderToCanvas.mockClear();
      emitter.emit(UPDATE_STORY_ARGS, {
        storyId: 'component-one--a',
        updatedArgs: { new: 'arg' },
      });
      await waitForRender();

      expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
        expect.objectContaining({
          forceRemount: false,
          storyContext: expect.objectContaining({
            initialArgs: { foo: 'a', one: 1 },
            args: { foo: 'a', new: 'arg', one: 'mapped-1' },
          }),
        }),
        'story-element'
      );
    });

    it('emits STORY_RENDERED', async () => {
      location.search = '?id=component-one--a';
      await createAndRenderPreview();

      mockChannel.emit.mockClear();
      emitter.emit(UPDATE_STORY_ARGS, {
        storyId: 'component-one--a',
        updatedArgs: { new: 'arg' },
      });
      await waitForRender();

      expect(mockChannel.emit).toHaveBeenCalledWith(STORY_RENDERED, 'component-one--a');
    });

    describe('if play function destructures mount', () => {
      it('passes forceRemount to renderToCanvas', async () => {
        location.search = '?id=component-one--a';
        const newImportFn = vi.fn(async (path) => {
          if (path === './src/ComponentOne.stories.js') {
            return {
              ...componentOneExports,
              a: { ...componentOneExports.a, play: ({ mount }: any) => mount() },
            };
          }
          return importFn(path);
        });
        await createAndRenderPreview({ importFn: newImportFn });

        mockChannel.emit.mockClear();
        projectAnnotations.renderToCanvas.mockClear();
        emitter.emit(UPDATE_STORY_ARGS, {
          storyId: 'component-one--a',
          updatedArgs: { new: 'arg' },
        });
        await waitForRender();

        expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
          expect.objectContaining({
            forceRemount: true,
            storyContext: expect.objectContaining({
              initialArgs: { foo: 'a', one: 1 },
              args: { foo: 'a', new: 'arg', one: 'mapped-1' },
            }),
          }),
          'story-element'
        );
      });
    });

    describe('while story is still rendering', () => {
      it('runs loaders again after renderToCanvas is done', async () => {
        // Arrange - set up a gate to control when the loaders run
        const [loadersRanGate, openLoadersRanGate] = createGate();
        const [blockLoadersGate, openBlockLoadersGate] = createGate();

        location.search = '?id=component-one--a';
        componentOneExports.default.loaders[0].mockImplementationOnce(async (input) => {
          openLoadersRanGate();
          return blockLoadersGate;
        });

        // Act - render the first time
        await new PreviewWeb(importFn, getProjectAnnotations).ready();
        await loadersRanGate;

        // Assert - loader to be called the first time
        expect(componentOneExports.default.loaders[0]).toHaveBeenCalledOnce();
        expect(componentOneExports.default.loaders[0]).toHaveBeenCalledWith(
          expect.objectContaining({
            args: { foo: 'a', one: 'mapped-1' },
          })
        );

        // Act - update the args (while loader is still running)
        emitter.emit(UPDATE_STORY_ARGS, {
          storyId: 'component-one--a',
          updatedArgs: { new: 'arg' },
        });

        // Arrange - open the gate to let the loader finish and wait for render
        openBlockLoadersGate({ l: 8 });
        await waitForRender();

        // Assert - renderToCanvas to be called the first time with initial args and returned `loaded` value.
        expect(projectAnnotations.renderToCanvas).toHaveBeenCalledOnce();
        expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
          expect.objectContaining({
            forceRemount: true,
            storyContext: expect.objectContaining({
              loaded: { l: 8 }, // This is the value returned by the *first* loader call
              args: { foo: 'a', one: 'mapped-1' },
            }),
          }),
          'story-element'
        );
        // Assert - loaders are not run again yet
        expect(componentOneExports.default.loaders[0]).toHaveBeenCalledOnce();

        // Arrange - wait for loading and rendering to finish a second time
        mockChannel.emit.mockClear();
        await waitForRender();
        // Assert - loader is called a second time with updated args
        await vi.waitFor(() => {
          expect(projectAnnotations.renderToCanvas).toHaveBeenCalledTimes(2);
          expect(componentOneExports.default.loaders[0]).toHaveBeenCalledWith(
            expect.objectContaining({
              args: { foo: 'a', new: 'arg', one: 'mapped-1' },
            })
          );
        });

        // Assert - renderToCanvas is called a second time with updated args
        expect(projectAnnotations.renderToCanvas).toHaveBeenCalledTimes(2);
        expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
          expect.objectContaining({
            forceRemount: false,
            storyContext: expect.objectContaining({
              loaded: { l: 7 }, // This is the value returned by the *second* loader call
              args: { foo: 'a', new: 'arg', one: 'mapped-1' },
            }),
          }),
          'story-element'
        );
      });

      it('renders a second time after the already running renderToCanvas is done', async () => {
        const [gate, openGate] = createGate();

        location.search = '?id=component-one--a';
        projectAnnotations.renderToCanvas.mockImplementation(async () => gate);

        await new PreviewWeb(importFn, getProjectAnnotations).ready();
        await waitForRenderPhase('rendering');

        emitter.emit(UPDATE_STORY_ARGS, {
          storyId: 'component-one--a',
          updatedArgs: { new: 'arg' },
        });

        // Now let the first renderToCanvas call resolve
        openGate();
        expect(projectAnnotations.renderToCanvas).toHaveBeenCalledTimes(1);
        expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
          expect.objectContaining({
            forceRemount: true,
            storyContext: expect.objectContaining({
              loaded: { l: 7 },
              args: { foo: 'a', one: 'mapped-1' },
            }),
          }),
          'story-element'
        );

        // Wait for the second render to finish
        mockChannel.emit.mockClear();
        await waitForRender();
        await waitForRenderPhase('rendering');

        // Expect the second render to have the updated args
        expect(projectAnnotations.renderToCanvas).toHaveBeenCalledTimes(2);
        expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
          expect.objectContaining({
            forceRemount: false,
            storyContext: expect.objectContaining({
              loaded: { l: 7 },
              args: { foo: 'a', new: 'arg', one: 'mapped-1' },
            }),
          }),
          'story-element'
        );
      });

      it('calls renderToCanvas again if play function is running', async () => {
        const [gate, openGate] = createGate();
        componentOneExports.a.play.mockImplementationOnce(async () => gate);

        const renderToCanvasCalled = new Promise((resolve) => {
          projectAnnotations.renderToCanvas.mockImplementation(() => {
            resolve(null);
          });
        });

        location.search = '?id=component-one--a';
        await new PreviewWeb(importFn, getProjectAnnotations).ready();
        await waitForRenderPhase('playing');

        await renderToCanvasCalled;
        // Story gets rendered with original args
        expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
          expect.objectContaining({
            forceRemount: true,
            storyContext: expect.objectContaining({
              loaded: { l: 7 },
              args: { foo: 'a', one: 'mapped-1' },
            }),
          }),
          'story-element'
        );

        emitter.emit(UPDATE_STORY_ARGS, {
          storyId: 'component-one--a',
          updatedArgs: { new: 'arg' },
        });

        // The second call should emit STORY_RENDERED
        await waitForRender();

        // Story gets rendered with updated args
        expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
          expect.objectContaining({
            forceRemount: false,
            storyContext: expect.objectContaining({
              loaded: { l: 7 },
              args: { foo: 'a', new: 'arg', one: 'mapped-1' },
            }),
          }),
          'story-element'
        );

        // Now let the playFunction call resolve
        openGate();
      });
    });

    describe('in docs mode', () => {
      it('does not re-render the docs container', async () => {
        location.search = '?id=component-one--docs&viewMode=docs';

        await createAndRenderPreview();

        docsRenderer.render.mockClear();
        mockChannel.emit.mockClear();
        emitter.emit(UPDATE_STORY_ARGS, {
          storyId: 'component-one--a',
          updatedArgs: { new: 'arg' },
        });
        await waitForEvents([STORY_ARGS_UPDATED]);

        expect(docsRenderer.render).not.toHaveBeenCalled();
      });

      describe('when renderStoryToElement was called', () => {
        const callbacks = { showMain: vi.fn(), showError: vi.fn(), showException: vi.fn() };
        it('re-renders the story', async () => {
          location.search = '?id=component-one--docs&viewMode=docs';

          const preview = await createAndRenderPreview();
          await waitForRender();

          mockChannel.emit.mockClear();
          // @ts-expect-error Ignore protected property
          const story = await (preview.storyStoreValue as StoryStore<Renderer>)?.loadStory({
            storyId: 'component-one--a',
          });
          preview.renderStoryToElement(story, 'story-element' as any, callbacks, {});
          await waitForRender();

          expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
            expect.objectContaining({
              storyContext: expect.objectContaining({
                args: { foo: 'a', one: 'mapped-1' },
              }),
            }),
            'story-element'
          );

          docsRenderer.render.mockClear();
          mockChannel.emit.mockClear();
          emitter.emit(UPDATE_STORY_ARGS, {
            storyId: 'component-one--a',
            updatedArgs: { new: 'arg' },
          });
          await waitForRender();

          expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
            expect.objectContaining({
              storyContext: expect.objectContaining({
                args: { foo: 'a', new: 'arg', one: 'mapped-1' },
              }),
            }),
            'story-element'
          );
        });

        it('does not re-render the story when forceInitialArgs=true', async () => {
          location.search = '?id=component-one--docs&viewMode=docs';

          const preview = await createAndRenderPreview();
          await waitForRender();

          mockChannel.emit.mockClear();
          // @ts-expect-error Ignore protected property
          const story = await (preview.storyStoreValue as StoryStore<Renderer>)?.loadStory({
            storyId: 'component-one--a',
          });
          preview.renderStoryToElement(story, 'story-element' as any, callbacks, {
            forceInitialArgs: true,
          });
          await waitForRender();

          expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
            expect.objectContaining({
              storyContext: expect.objectContaining({
                args: { foo: 'a', one: 'mapped-1' },
              }),
            }),
            'story-element'
          );

          docsRenderer.render.mockClear();
          mockChannel.emit.mockClear();
          emitter.emit(UPDATE_STORY_ARGS, {
            storyId: 'component-one--a',
            updatedArgs: { new: 'arg' },
          });
          await waitForEvents([STORY_ARGS_UPDATED]);

          // We don't re-render the story
          await expect(waitForRender).rejects.toThrow();
          expect(projectAnnotations.renderToCanvas).toHaveBeenCalledTimes(1);
        });
      });
    });
  });

  describe('onPreloadStories', () => {
    it('loads stories', async () => {
      location.search = '?id=component-one--docs&viewMode=docs';
      const preview = await createAndRenderPreview();
      await waitForRender();

      vi.mocked(importFn).mockClear();
      await preview.onPreloadStories({ ids: ['component-two--c'] });
      expect(importFn).toHaveBeenCalledWith('./src/ComponentTwo.stories.js');
    });

    it('loads legacy docs entries', async () => {
      location.search = '?id=component-one--docs&viewMode=docs';
      const preview = await createAndRenderPreview();
      await waitForRender();

      vi.mocked(importFn).mockClear();
      await preview.onPreloadStories({ ids: ['component-one--docs'] });
      expect(importFn).toHaveBeenCalledWith('./src/ComponentOne.stories.js');
    });

    it('loads modern docs entries', async () => {
      location.search = '?id=component-one--docs&viewMode=docs';
      const preview = await createAndRenderPreview();
      await waitForRender();

      vi.mocked(importFn).mockClear();
      await preview.onPreloadStories({ ids: ['introduction--docs'] });
      expect(importFn).toHaveBeenCalledWith('./src/Introduction.mdx');
    });
    it('loads imports of modern docs entries', async () => {
      location.search = '?id=component-one--docs&viewMode=docs';
      const preview = await createAndRenderPreview();
      await waitForRender();

      vi.mocked(importFn).mockClear();
      await preview.onPreloadStories({ ids: ['introduction--docs'] });
      expect(importFn).toHaveBeenCalledWith('./src/ComponentTwo.stories.js');
    });

    it('starts the newest batch once the one in flight finishes', async () => {
      location.search = '?id=component-one--docs&viewMode=docs';
      const preview = await createAndRenderPreview();
      await waitForRender();

      vi.mocked(importFn).mockClear();
      const [gate, openGate] = createGate();
      vi.mocked(importFn).mockImplementationOnce(() => gate.then(() => componentTwoExports));
      const inFlight = preview.onPreloadStories({ ids: ['component-two--c'] });
      await vi.waitFor(() =>
        expect(importFn).toHaveBeenCalledWith('./src/ComponentTwo.stories.js')
      );

      const next = preview.onPreloadStories({ ids: ['component-one--e'] });
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(importFn).not.toHaveBeenCalledWith('./src/ExtraComponentOne.stories.js');

      openGate();
      await Promise.all([inFlight, next]);
      expect(importFn).toHaveBeenCalledWith('./src/ExtraComponentOne.stories.js');
    });

    it('drops a batch superseded before it starts', async () => {
      location.search = '?id=component-one--docs&viewMode=docs';
      const preview = await createAndRenderPreview();
      await waitForRender();

      vi.mocked(importFn).mockClear();
      const [gate, openGate] = createGate();
      vi.mocked(importFn).mockImplementationOnce(() => gate.then(() => componentTwoExports));
      const inFlight = preview.onPreloadStories({ ids: ['component-two--c'] });
      await vi.waitFor(() =>
        expect(importFn).toHaveBeenCalledWith('./src/ComponentTwo.stories.js')
      );

      const superseded = preview.onPreloadStories({ ids: ['component-one--e'] });
      const newest = preview.onPreloadStories({ ids: ['introduction--docs'] });
      openGate();
      await Promise.all([inFlight, superseded, newest]);

      expect(importFn).toHaveBeenCalledWith('./src/Introduction.mdx');
      expect(importFn).not.toHaveBeenCalledWith('./src/ExtraComponentOne.stories.js');
    });

    it('does not let a sibling request replace a waiting hover request', async () => {
      location.search = '?id=component-one--docs&viewMode=docs';
      const preview = await createAndRenderPreview();
      await waitForRender();

      vi.mocked(importFn).mockClear();
      const [gate, openGate] = createGate();
      vi.mocked(importFn).mockImplementationOnce(() => gate.then(() => componentTwoExports));
      const inFlight = preview.onPreloadStories({ ids: ['component-two--c'], source: 'hover' });
      await vi.waitFor(() =>
        expect(importFn).toHaveBeenCalledWith('./src/ComponentTwo.stories.js')
      );

      const hover = preview.onPreloadStories({ ids: ['component-one--e'], source: 'hover' });
      const sibling = preview.onPreloadStories({ ids: ['component-one--a'], source: 'sibling' });
      openGate();
      await Promise.all([inFlight, hover, sibling]);

      expect(importFn).toHaveBeenCalledWith('./src/ExtraComponentOne.stories.js');
      expect(importFn).toHaveBeenCalledWith('./src/ComponentOne.stories.js');
    });

    it('runs a waiting sibling request after the interactive ones', async () => {
      location.search = '?id=component-one--docs&viewMode=docs';
      const preview = await createAndRenderPreview();
      await waitForRender();

      vi.mocked(importFn).mockClear();
      const [gate, openGate] = createGate();
      vi.mocked(importFn).mockImplementationOnce(() => gate.then(() => componentTwoExports));
      const inFlight = preview.onPreloadStories({ ids: ['component-two--c'], source: 'hover' });
      await vi.waitFor(() =>
        expect(importFn).toHaveBeenCalledWith('./src/ComponentTwo.stories.js')
      );

      const sibling = preview.onPreloadStories({ ids: ['component-one--a'], source: 'sibling' });
      const hover = preview.onPreloadStories({ ids: ['component-one--e'], source: 'hover' });
      openGate();
      await Promise.all([inFlight, sibling, hover]);

      expect(vi.mocked(importFn).mock.calls.map(([path]) => path)).toEqual([
        './src/ComponentTwo.stories.js',
        './src/ExtraComponentOne.stories.js',
        './src/ComponentOne.stories.js',
      ]);
    });
  });

  describe('onResetArgs', () => {
    it('emits STORY_ARGS_UPDATED', async () => {
      location.search = '?id=component-one--a';
      await createAndRenderPreview();

      mockChannel.emit.mockClear();
      emitter.emit(UPDATE_STORY_ARGS, {
        storyId: 'component-one--a',
        updatedArgs: { foo: 'new' },
      });

      await waitForEvents([STORY_ARGS_UPDATED]);
      expect(mockChannel.emit).toHaveBeenCalledWith(STORY_ARGS_UPDATED, {
        storyId: 'component-one--a',
        args: { foo: 'new', one: 1 },
      });

      mockChannel.emit.mockClear();
      emitter.emit(RESET_STORY_ARGS, {
        storyId: 'component-one--a',
        argNames: ['foo'],
      });

      await waitForEvents([STORY_ARGS_UPDATED]);

      expect(mockChannel.emit).toHaveBeenCalledWith(STORY_ARGS_UPDATED, {
        storyId: 'component-one--a',
        args: { foo: 'a', one: 1 },
      });
    });

    it('resets a single arg', async () => {
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();
      const onUpdateArgsSpy = vi.spyOn(preview, 'onUpdateArgs');

      mockChannel.emit.mockClear();
      emitter.emit(UPDATE_STORY_ARGS, {
        storyId: 'component-one--a',
        updatedArgs: { foo: 'new', new: 'value' },
      });
      await waitForEvents([STORY_ARGS_UPDATED]);

      mockChannel.emit.mockClear();
      emitter.emit(RESET_STORY_ARGS, {
        storyId: 'component-one--a',
        argNames: ['foo'],
      });

      await waitForRender();

      expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
        expect.objectContaining({
          forceRemount: false,
          storyContext: expect.objectContaining({
            initialArgs: { foo: 'a', one: 1 },
            args: { foo: 'a', new: 'value', one: 'mapped-1' },
          }),
        }),
        'story-element'
      );

      await waitForEvents([STORY_ARGS_UPDATED]);
      expect(mockChannel.emit).toHaveBeenCalledWith(STORY_ARGS_UPDATED, {
        storyId: 'component-one--a',
        args: { foo: 'a', new: 'value', one: 1 },
      });

      expect(onUpdateArgsSpy).toHaveBeenCalledWith({
        storyId: 'component-one--a',
        updatedArgs: { foo: 'a' },
      });
    });

    it('resets all args after one is updated', async () => {
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();
      const onUpdateArgsSpy = vi.spyOn(preview, 'onUpdateArgs');

      emitter.emit(UPDATE_STORY_ARGS, {
        storyId: 'component-one--a',
        updatedArgs: { foo: 'new' },
      });
      await waitForEvents([STORY_ARGS_UPDATED]);

      mockChannel.emit.mockClear();
      emitter.emit(RESET_STORY_ARGS, {
        storyId: 'component-one--a',
      });

      await waitForRender();

      expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
        expect.objectContaining({
          forceRemount: false,
          storyContext: expect.objectContaining({
            initialArgs: { foo: 'a', one: 1 },
            args: { foo: 'a', one: 'mapped-1' },
          }),
        }),
        'story-element'
      );

      await waitForEvents([STORY_ARGS_UPDATED]);
      expect(mockChannel.emit).toHaveBeenCalledWith(STORY_ARGS_UPDATED, {
        storyId: 'component-one--a',
        args: { foo: 'a', one: 1 },
      });

      expect(onUpdateArgsSpy).toHaveBeenCalledWith({
        storyId: 'component-one--a',
        updatedArgs: { foo: 'a', one: 1 },
      });
    });

    it('resets all args', async () => {
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();
      const onUpdateArgsSpy = vi.spyOn(preview, 'onUpdateArgs');

      emitter.emit(UPDATE_STORY_ARGS, {
        storyId: 'component-one--a',
        updatedArgs: { foo: 'new', new: 'value' },
      });
      await waitForEvents([STORY_ARGS_UPDATED]);

      mockChannel.emit.mockClear();
      emitter.emit(RESET_STORY_ARGS, {
        storyId: 'component-one--a',
      });

      await waitForRender();

      expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
        expect.objectContaining({
          forceRemount: false,
          storyContext: expect.objectContaining({
            initialArgs: { foo: 'a', one: 1 },
            args: { foo: 'a', one: 'mapped-1' },
          }),
        }),
        'story-element'
      );

      await waitForEvents([STORY_ARGS_UPDATED]);
      expect(mockChannel.emit).toHaveBeenCalledWith(STORY_ARGS_UPDATED, {
        storyId: 'component-one--a',
        args: { foo: 'a', one: 1 },
      });

      expect(onUpdateArgsSpy).toHaveBeenCalledWith({
        storyId: 'component-one--a',
        updatedArgs: { foo: 'a', new: undefined, one: 1 },
      });
    });

    it('resets all args when one arg is undefined', async () => {
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();
      const onUpdateArgsSpy = vi.spyOn(preview, 'onUpdateArgs');

      emitter.emit(UPDATE_STORY_ARGS, {
        storyId: 'component-one--a',
        updatedArgs: { foo: undefined },
      });
      await waitForEvents([STORY_ARGS_UPDATED]);

      mockChannel.emit.mockClear();
      emitter.emit(RESET_STORY_ARGS, {
        storyId: 'component-one--a',
      });

      await waitForRender();

      expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
        expect.objectContaining({
          forceRemount: false,
          storyContext: expect.objectContaining({
            initialArgs: { foo: 'a', one: 1 },
            args: { foo: 'a', one: 'mapped-1' },
          }),
        }),
        'story-element'
      );

      await waitForEvents([STORY_ARGS_UPDATED]);
      expect(mockChannel.emit).toHaveBeenCalledWith(STORY_ARGS_UPDATED, {
        storyId: 'component-one--a',
        args: { foo: 'a', one: 1 },
      });

      expect(onUpdateArgsSpy).toHaveBeenCalledWith({
        storyId: 'component-one--a',
        updatedArgs: { foo: 'a', one: 1 },
      });
    });
  });

  describe('on FORCE_RE_RENDER', () => {
    it('rerenders the story with the same args', async () => {
      location.search = '?id=component-one--a';
      await createAndRenderPreview();

      mockChannel.emit.mockClear();
      projectAnnotations.renderToCanvas.mockClear();
      emitter.emit(FORCE_RE_RENDER);
      await waitForRender();

      expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
        expect.objectContaining({ forceRemount: false }),
        'story-element'
      );
    });
  });

  describe('on FORCE_REMOUNT', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('remounts the story with the same args', async () => {
      location.search = '?id=component-one--a';
      await createAndRenderPreview();

      mockChannel.emit.mockClear();
      projectAnnotations.renderToCanvas.mockClear();
      emitter.emit(FORCE_REMOUNT, { storyId: 'component-one--a' });
      await waitForRender();

      expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
        expect.objectContaining({ forceRemount: true }),
        'story-element'
      );
    });

    it('aborts render function for initial story', async () => {
      const [gate, openGate] = createGate();

      location.search = '?id=component-one--a';
      projectAnnotations.renderToCanvas.mockImplementation(async () => gate);
      await new PreviewWeb(importFn, getProjectAnnotations).ready();
      await waitForRenderPhase('rendering');

      expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
        expect.objectContaining({
          forceRemount: true,
          storyContext: expect.objectContaining({
            id: 'component-one--a',
            loaded: { l: 7 },
          }),
        }),
        'story-element'
      );

      mockChannel.emit.mockClear();
      emitter.emit(FORCE_REMOUNT, { storyId: 'component-one--a' });

      // Now let the renderToCanvas call resolve
      openGate();
      await waitForRenderPhase('aborted');

      // allow teardown to complete its retries
      vi.runOnlyPendingTimers();

      await waitForRenderPhase('rendering');
      expect(projectAnnotations.renderToCanvas).toHaveBeenCalledTimes(2);

      await waitForRenderPhase('playing');
      expect(componentOneExports.a.play).toHaveBeenCalledTimes(1);

      await waitForRenderPhase('completed');
      expect(mockChannel.emit).toHaveBeenCalledWith(STORY_RENDERED, 'component-one--a');

      await waitForQuiescence();
    });
  });

  describe('concurrent renderSelection calls', () => {
    it('drops a selection that was superseded while the previous render was tearing down', async () => {
      const [teardownGate, openTeardownGate] = createGate();
      const [replacementGate, openReplacementGate] = createGate();
      let replacementLoadStarted = () => {};
      const replacementStarted = new Promise<void>((resolve) => {
        replacementLoadStarted = resolve;
      });

      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();

      teardownrenderToCanvas.mockImplementationOnce(async () => teardownGate);
      preview.selectionStore.setSelection({
        storyId: 'component-one--b',
        viewMode: 'story',
      });
      // @ts-expect-error Ignore protected method
      const selectionB = preview.renderSelection();
      await vi.waitFor(() => expect(teardownrenderToCanvas).toHaveBeenCalledOnce());

      componentOneExports.default.loaders[0].mockImplementationOnce(async () => {
        replacementLoadStarted();
        return replacementGate;
      });
      preview.selectionStore.setSelection({
        storyId: 'component-one--a',
        viewMode: 'story',
      });
      // @ts-expect-error Ignore protected method
      const selectionA = preview.renderSelection();
      await vi.waitFor(() => expect(preview.currentRender?.id).toBe('component-one--a'));

      mockChannel.emit.mockClear();
      openTeardownGate();
      await selectionB;
      await replacementStarted;

      expect(mockChannel.emit).not.toHaveBeenCalledWith(
        STORY_PREPARED,
        expect.objectContaining({ id: 'component-one--b' })
      );
      expect(projectAnnotations.renderToCanvas).toHaveBeenCalledOnce();

      openReplacementGate({ l: 9 });
      await selectionA;
    });

    it('tears down a superseded docs render so it cannot be reused without rendering', async () => {
      const [teardownGate, openTeardownGate] = createGate();
      const [replacementGate, openReplacementGate] = createGate();
      let replacementLoadStarted = () => {};
      const replacementStarted = new Promise<void>((resolve) => {
        replacementLoadStarted = resolve;
      });

      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();

      teardownrenderToCanvas.mockImplementationOnce(async () => teardownGate);
      preview.selectionStore.setSelection({
        storyId: 'component-one--docs',
        viewMode: 'docs',
      });
      // @ts-expect-error Ignore protected method
      const selectionDocs = preview.renderSelection();
      await vi.waitFor(() => expect(teardownrenderToCanvas).toHaveBeenCalledOnce());

      componentOneExports.default.loaders[0].mockImplementationOnce(async () => {
        replacementLoadStarted();
        return replacementGate;
      });
      preview.selectionStore.setSelection({
        storyId: 'component-one--a',
        viewMode: 'story',
      });
      // @ts-expect-error Ignore protected method
      const selectionA = preview.renderSelection();
      await vi.waitFor(() => expect(preview.currentRender?.id).toBe('component-one--a'));

      mockChannel.emit.mockClear();
      openTeardownGate();
      await selectionDocs;
      await replacementStarted;

      expect(mockChannel.emit).not.toHaveBeenCalledWith(
        DOCS_PREPARED,
        expect.objectContaining({ id: 'component-one--docs' })
      );

      openReplacementGate({ l: 9 });
      await selectionA;
    });

    it('mounts the newest story only after the story on screen has run its cleanup', async () => {
      const [cleanupGate, openCleanupGate] = createGate();
      const cleanup = vi.fn(() => cleanupGate);
      const exportsWithCleanup = toMerged(componentOneExports, {
        default: { beforeEach: () => cleanup },
      });
      const importFnWithCleanup = vi.fn(async (path: string) =>
        path === './src/ComponentOne.stories.js' ? exportsWithCleanup : importFn(path)
      );
      location.search = '?id=component-one--a';
      await createAndRenderPreview({ importFn: importFnWithCleanup });

      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-one--b', viewMode: 'story' });
      await vi.waitFor(() => expect(cleanup).toHaveBeenCalledOnce());
      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-two--c', viewMode: 'story' });
      await vi.waitFor(() =>
        expect(importFnWithCleanup).toHaveBeenLastCalledWith('./src/ComponentTwo.stories.js')
      );

      expect(projectAnnotations.renderToCanvas).toHaveBeenCalledOnce();

      openCleanupGate();
      await vi.waitFor(() => expect(projectAnnotations.renderToCanvas).toHaveBeenCalledTimes(2));

      expect(projectAnnotations.renderToCanvas).toHaveBeenLastCalledWith(
        expect.objectContaining({ id: 'component-two--c' }),
        'story-element'
      );
      expect(teardownrenderToCanvas).toHaveBeenCalledOnce();
      expect(teardownrenderToCanvas.mock.invocationCallOrder[0]).toBeLessThan(
        projectAnnotations.renderToCanvas.mock.invocationCallOrder[1]
      );
      expect(mockChannel.emit).not.toHaveBeenCalledWith(
        STORY_PREPARED,
        expect.objectContaining({ id: 'component-one--b' })
      );
    });

    it('tears down the story on screen before mounting while an earlier selection still loads', async () => {
      const [importGate, openImportGate] = createGate();
      let componentOneImports = 0;
      const slowImportFn = vi.fn(async (path: string) => {
        if (path === './src/ComponentOne.stories.js' && ++componentOneImports === 2) {
          await importGate;
        }
        return importFn(path);
      });
      location.search = '?id=component-one--a';
      await createAndRenderPreview({ importFn: slowImportFn });

      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-one--b', viewMode: 'story' });
      await vi.waitFor(() => expect(componentOneImports).toBe(2));
      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-two--c', viewMode: 'story' });
      await vi.waitFor(() => expect(projectAnnotations.renderToCanvas).toHaveBeenCalledTimes(2));

      expect(teardownrenderToCanvas).toHaveBeenCalledOnce();
      expect(teardownrenderToCanvas.mock.invocationCallOrder[0]).toBeLessThan(
        projectAnnotations.renderToCanvas.mock.invocationCallOrder[1]
      );

      openImportGate();
      await waitForQuiescence();

      expect(teardownrenderToCanvas).toHaveBeenCalledOnce();
      expect(projectAnnotations.renderToCanvas).toHaveBeenCalledTimes(2);
    });

    it('unmounts the docs page before mounting a story while an earlier selection still loads', async () => {
      const [importGate, openImportGate] = createGate();
      let componentTwoImports = 0;
      const slowImportFn = vi.fn(async (path: string) => {
        if (path === './src/ComponentTwo.stories.js' && ++componentTwoImports === 1) {
          await importGate;
        }
        return importFn(path);
      });
      location.search = '?id=component-one--docs&viewMode=docs';
      await createAndRenderPreview({ importFn: slowImportFn });
      docsRenderer.unmount.mockClear();

      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-two--c', viewMode: 'story' });
      await vi.waitFor(() => expect(componentTwoImports).toBe(1));
      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-one--a', viewMode: 'story' });
      await vi.waitFor(() => expect(projectAnnotations.renderToCanvas).toHaveBeenCalledOnce());

      expect(docsRenderer.unmount).toHaveBeenCalledOnce();
      expect(docsRenderer.unmount.mock.invocationCallOrder[0]).toBeLessThan(
        projectAnnotations.renderToCanvas.mock.invocationCallOrder[0]
      );

      mockChannel.emit.mockClear();
      openImportGate();
      await waitForRenderPhase('aborted');
    });

    it('unmounts the docs page a missing story left mounted while an earlier selection still loads', async () => {
      const [importGate] = createGate();
      let componentTwoImports = 0;
      const slowImportFn = vi.fn(async (path: string) => {
        if (path === './src/ComponentTwo.stories.js' && ++componentTwoImports === 1) {
          await importGate;
        }
        return importFn(path);
      });
      location.search = '?id=component-one--docs&viewMode=docs';
      await createAndRenderPreview({ importFn: slowImportFn });

      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-one--missing', viewMode: 'story' });
      await waitForEvents([STORY_MISSING]);
      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-two--c', viewMode: 'story' });
      await vi.waitFor(() => expect(componentTwoImports).toBe(1));
      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-one--a', viewMode: 'story' });
      await vi.waitFor(() => expect(projectAnnotations.renderToCanvas).toHaveBeenCalledOnce());

      expect(docsRenderer.unmount).toHaveBeenCalledOnce();
    });

    it('keeps the newest update of the story on screen intact while an earlier update loads late', async () => {
      const [importGate, openImportGate] = createGate();
      let firstUpdateLoading = false;
      const cleanup = vi.fn();
      const version = (foo: string) =>
        toMerged(componentOneExports, {
          default: { beforeEach: () => cleanup },
          a: { args: { foo } },
        });
      const initial = version('initial');
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview({
        importFn: async (path) =>
          path === './src/ComponentOne.stories.js' ? initial : importFn(path),
      });

      const firstUpdate = preview.onStoriesChanged({
        importFn: async (path) => {
          if (path !== './src/ComponentOne.stories.js') {
            return importFn(path);
          }
          firstUpdateLoading = true;
          await importGate;
          return version('first update');
        },
      });
      await vi.waitFor(() => expect(firstUpdateLoading).toBe(true));
      const finalUpdate = version('final update');
      await preview.onStoriesChanged({
        importFn: async (path) =>
          path === './src/ComponentOne.stories.js' ? finalUpdate : importFn(path),
      });
      await vi.waitFor(() => expect(projectAnnotations.renderToCanvas).toHaveBeenCalledTimes(2));

      openImportGate();
      await firstUpdate;

      expect(projectAnnotations.renderToCanvas).toHaveBeenLastCalledWith(
        expect.objectContaining({
          storyContext: expect.objectContaining({
            args: expect.objectContaining({ foo: 'final update' }),
          }),
        }),
        'story-element'
      );
      expect(teardownrenderToCanvas).not.toHaveBeenCalled();
      expect(cleanup).toHaveBeenCalledOnce();
    });

    it('unmounts the story on screen once when docs replace an update of it that waits for its cleanup', async () => {
      const [cleanupGate, openCleanupGate] = createGate();
      const cleanup = vi.fn(() => cleanupGate);
      const version = (foo: string) =>
        toMerged(componentOneExports, {
          default: { beforeEach: () => cleanup },
          a: { args: { foo } },
        });
      const initial = version('initial');
      const update = version('update');
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview({
        importFn: async (path) =>
          path === './src/ComponentOne.stories.js' ? initial : importFn(path),
      });

      preview.onStoriesChanged({
        importFn: async (path) =>
          path === './src/ComponentOne.stories.js' ? update : importFn(path),
      });
      await vi.waitFor(() => expect(cleanup).toHaveBeenCalledOnce());
      mockChannel.emit.mockClear();
      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-one--docs', viewMode: 'docs' });
      await vi.waitFor(() => expect(preview.currentRender?.id).toBe('component-one--docs'));
      openCleanupGate();
      await waitForEvents([DOCS_RENDERED]);

      expect(teardownrenderToCanvas).toHaveBeenCalledOnce();
      expect(projectAnnotations.renderToCanvas).toHaveBeenCalledOnce();
    });

    it('tears down the story on screen when a missing story replaces a selection that still loads', async () => {
      const [importGate] = createGate();
      let componentOneImports = 0;
      const slowImportFn = vi.fn(async (path: string) => {
        if (path === './src/ComponentOne.stories.js' && ++componentOneImports === 2) {
          await importGate;
        }
        return importFn(path);
      });
      location.search = '?id=component-one--a';
      await createAndRenderPreview({ importFn: slowImportFn });

      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-one--b', viewMode: 'story' });
      await vi.waitFor(() => expect(componentOneImports).toBe(2));
      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-one--missing', viewMode: 'story' });
      await waitForEvents([STORY_MISSING]);

      expect(teardownrenderToCanvas).toHaveBeenCalledOnce();
    });

    it('does not show a missing story error over a story selected while the story on screen tears down', async () => {
      const [cleanupGate, openCleanupGate] = createGate();
      const cleanup = vi.fn(() => cleanupGate);
      const exportsWithCleanup = toMerged(componentOneExports, {
        default: { beforeEach: () => cleanup },
      });
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview({
        importFn: async (path) =>
          path === './src/ComponentOne.stories.js' ? exportsWithCleanup : importFn(path),
      });

      mockChannel.emit.mockClear();
      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-one--missing', viewMode: 'story' });
      await vi.waitFor(() => expect(cleanup).toHaveBeenCalledOnce());
      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-two--c', viewMode: 'story' });
      await vi.waitFor(() => expect(preview.currentRender?.id).toBe('component-two--c'));
      openCleanupGate();
      await waitForRender();

      expect(mockChannel.emit).not.toHaveBeenCalledWith(STORY_MISSING, 'component-one--missing');
      expect(projectAnnotations.renderToCanvas).toHaveBeenLastCalledWith(
        expect.objectContaining({ id: 'component-two--c' }),
        'story-element'
      );
    });

    it('does not show a load error over a story selected while the story on screen tears down', async () => {
      const [cleanupGate, openCleanupGate] = createGate();
      const cleanup = vi.fn(() => cleanupGate);
      const exportsWithCleanup = toMerged(componentOneExports, {
        default: { beforeEach: () => cleanup },
      });
      let componentOneImports = 0;
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview({
        importFn: async (path) => {
          if (path !== './src/ComponentOne.stories.js') {
            return importFn(path);
          }
          componentOneImports += 1;
          if (componentOneImports === 2) {
            throw new Error('import failed');
          }
          return exportsWithCleanup;
        },
      });

      mockChannel.emit.mockClear();
      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-one--b', viewMode: 'story' });
      await vi.waitFor(() => expect(cleanup).toHaveBeenCalledOnce());
      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-two--c', viewMode: 'story' });
      await vi.waitFor(() => expect(preview.currentRender?.id).toBe('component-two--c'));
      openCleanupGate();
      await waitForRender();

      expect(mockChannel.emit).not.toHaveBeenCalledWith(STORY_MISSING, 'component-one--b');
      expect(projectAnnotations.renderToCanvas).toHaveBeenLastCalledWith(
        expect.objectContaining({ id: 'component-two--c' }),
        'story-element'
      );
    });

    it('ignores the load error of a selection that a newer one replaced', async () => {
      const [importGate, openImportGate] = createGate();
      let componentOneImports = 0;
      const failingImportFn = vi.fn(async (path: string) => {
        if (path === './src/ComponentOne.stories.js' && ++componentOneImports === 2) {
          await importGate;
          throw new Error('import failed');
        }
        return importFn(path);
      });
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview({ importFn: failingImportFn });

      preview.selectionStore.setSelection({ storyId: 'component-one--b', viewMode: 'story' });
      // @ts-expect-error Ignore protected method
      const selectionB = preview.renderSelection();
      await vi.waitFor(() => expect(componentOneImports).toBe(2));
      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-two--c', viewMode: 'story' });
      await vi.waitFor(() => expect(projectAnnotations.renderToCanvas).toHaveBeenCalledTimes(2));

      mockChannel.emit.mockClear();
      openImportGate();
      await selectionB;

      expect(mockChannel.emit).not.toHaveBeenCalledWith(STORY_MISSING, 'component-one--b');
      expect(teardownrenderToCanvas).toHaveBeenCalledOnce();
    });

    it('keeps the cleanup of a story selected again while its previous render cleans up', async () => {
      const [cleanupGate, openCleanupGate] = createGate();
      const cleanupDone = vi.fn();
      const cleanup = vi.fn(async () => {
        await cleanupGate;
        cleanupDone();
      });
      const beforeEachHook = vi.fn(() => cleanup);
      const exportsWithCleanup = toMerged(componentOneExports, {
        default: { beforeEach: beforeEachHook },
      });
      const importFnWithCleanup = vi.fn(async (path: string) =>
        path === './src/ComponentOne.stories.js' ? exportsWithCleanup : importFn(path)
      );
      location.search = '?id=component-one--a';
      await createAndRenderPreview({ importFn: importFnWithCleanup });

      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-one--b', viewMode: 'story' });
      await vi.waitFor(() => expect(cleanup).toHaveBeenCalledOnce());
      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-one--a', viewMode: 'story' });
      await vi.waitFor(() => expect(importFnWithCleanup).toHaveBeenCalledTimes(3));

      openCleanupGate();
      await vi.waitFor(() => expect(projectAnnotations.renderToCanvas).toHaveBeenCalledTimes(2));

      expect(cleanupDone.mock.invocationCallOrder[0]).toBeLessThan(
        beforeEachHook.mock.invocationCallOrder[1]
      );

      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-two--c', viewMode: 'story' });
      await vi.waitFor(() => expect(projectAnnotations.renderToCanvas).toHaveBeenCalledTimes(3));

      expect(cleanup).toHaveBeenCalledTimes(2);
    });

    it('mounts the newest story even when the cleanup of the story on screen throws', async () => {
      const [cleanupGate, openCleanupGate] = createGate();
      const exportsWithCleanup = toMerged(componentOneExports, {
        default: {
          beforeEach: () => async () => {
            await cleanupGate;
            throw new Error('cleanup failed');
          },
        },
      });
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview({
        importFn: async (path) =>
          path === './src/ComponentOne.stories.js' ? exportsWithCleanup : importFn(path),
      });

      preview.selectionStore.setSelection({ storyId: 'component-one--b', viewMode: 'story' });
      // @ts-expect-error Ignore protected method
      const selectionB = preview.renderSelection();
      preview.selectionStore.setSelection({ storyId: 'component-two--c', viewMode: 'story' });
      // @ts-expect-error Ignore protected method
      const selectionC = preview.renderSelection();

      openCleanupGate();
      await selectionB;
      await selectionC;

      await vi.waitFor(() =>
        expect(projectAnnotations.renderToCanvas).toHaveBeenLastCalledWith(
          expect.objectContaining({ id: 'component-two--c' }),
          'story-element'
        )
      );
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'cleanup failed' })
      );
    });

    it('drops a selection that a newer selection tore down while it waited', async () => {
      const [teardownGate, openTeardownGate] = createGate();
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();

      teardownrenderToCanvas.mockImplementationOnce(async () => teardownGate);
      preview.selectionStore.setSelection({ storyId: 'component-one--b', viewMode: 'story' });
      // @ts-expect-error Ignore protected method
      const selectionB = preview.renderSelection();
      await vi.waitFor(() => expect(teardownrenderToCanvas).toHaveBeenCalledOnce());

      mockChannel.emit.mockClear();
      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-one--missing', viewMode: 'story' });
      await vi.waitFor(() => expect(preview.currentRender?.torndown).toBe(true));
      openTeardownGate();
      await selectionB;
      await waitForEvents([STORY_MISSING]);

      expect(mockChannel.emit).not.toHaveBeenCalledWith(
        STORY_PREPARED,
        expect.objectContaining({ id: 'component-one--b' })
      );
      expect(projectAnnotations.renderToCanvas).toHaveBeenCalledOnce();
    });

    it('changes story when an update overtakes a selection that still loads', async () => {
      const [importGate, openImportGate] = createGate();
      const [importedGate, openImportedGate] = createGate();
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();
      mockChannel.emit.mockClear();
      projectAnnotations.renderToCanvas.mockClear();

      vi.mocked(importFn).mockImplementationOnce(async (path) => {
        openImportedGate();
        await importGate;
        return importFn(path);
      });
      preview.selectionStore.setSelection({ storyId: 'component-one--b', viewMode: 'story' });
      // @ts-expect-error Ignore protected method
      const selectionB = preview.renderSelection();
      await importedGate;
      await preview.onStoriesChanged({ importFn });
      await waitForRender();
      openImportGate();
      await selectionB;

      expect(projectAnnotations.renderToCanvas).toHaveBeenCalledOnce();
      expect(teardownrenderToCanvas).toHaveBeenCalledOnce();
      expect(teardownrenderToCanvas).toHaveBeenCalledBefore(projectAnnotations.renderToCanvas);
      expect(mockChannel.emit).toHaveBeenCalledWith(STORY_CHANGED, 'component-one--b');
      expect(preview.view.prepareForStory).toHaveBeenLastCalledWith(
        expect.objectContaining({ id: 'component-one--b' }),
        { scrollReset: true }
      );
    });

    it('changes story when an update arrives while the story on screen tears down', async () => {
      const [teardownGate, openTeardownGate] = createGate();
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();
      teardownrenderToCanvas.mockImplementationOnce(async () => teardownGate);
      mockChannel.emit.mockClear();
      projectAnnotations.renderToCanvas.mockClear();

      preview.selectionStore.setSelection({ storyId: 'component-one--b', viewMode: 'story' });
      // @ts-expect-error Ignore protected method
      const selectionB = preview.renderSelection();
      await vi.waitFor(() => expect(teardownrenderToCanvas).toHaveBeenCalledOnce());

      const updatedImportFn = vi.fn((path: string) => importFn(path));
      const update = preview.onStoriesChanged({ importFn: updatedImportFn });
      await vi.waitFor(() => expect(updatedImportFn).toHaveBeenCalled());
      expect(projectAnnotations.renderToCanvas).not.toHaveBeenCalled();

      openTeardownGate();
      await Promise.all([selectionB, update]);
      await waitForRender();

      expect(teardownrenderToCanvas).toHaveBeenCalledOnce();
      expect(projectAnnotations.renderToCanvas).toHaveBeenCalledOnce();
      expect(mockChannel.emit).toHaveBeenCalledWith(STORY_CHANGED, 'component-one--b');
      expect(preview.view.prepareForStory).toHaveBeenLastCalledWith(
        expect.objectContaining({ id: 'component-one--b' }),
        { scrollReset: true }
      );
    });

    it('keeps the story and scroll position when an update retries a story that failed to load', async () => {
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();
      mockChannel.emit.mockClear();
      projectAnnotations.renderToCanvas.mockClear();

      vi.mocked(importFn).mockImplementationOnce(async () => {
        throw new Error('import failed');
      });
      emitter.emit(SET_CURRENT_STORY, { storyId: 'component-one--b', viewMode: 'story' });
      await waitForEvents([STORY_MISSING]);

      mockChannel.emit.mockClear();
      preview.onStoriesChanged({ importFn });
      await waitForRender();

      expect(projectAnnotations.renderToCanvas).toHaveBeenCalledOnce();
      expect(teardownrenderToCanvas).toHaveBeenCalledOnce();
      expect(mockChannel.emit).not.toHaveBeenCalledWith(STORY_CHANGED, 'component-one--b');
      expect(preview.view.prepareForStory).toHaveBeenLastCalledWith(
        expect.objectContaining({ id: 'component-one--b' }),
        { scrollReset: false }
      );
    });

    it('mounts the next story and the one after it when unmounting the story on screen fails', async () => {
      const error = new Error('unmount failed');
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();
      teardownrenderToCanvas.mockImplementationOnce(async () => {
        throw error;
      });

      mockChannel.emit.mockClear();
      preview.selectionStore.setSelection({ storyId: 'component-one--b', viewMode: 'story' });
      // @ts-expect-error Ignore protected method
      await preview.renderSelection();
      await waitForRender();
      expect(logger.error).toHaveBeenCalledWith(error);
      expect(mockChannel.emit).toHaveBeenCalledWith(STORY_RENDERED, 'component-one--b');

      mockChannel.emit.mockClear();
      preview.selectionStore.setSelection({ storyId: 'component-two--c', viewMode: 'story' });
      // @ts-expect-error Ignore protected method
      await preview.renderSelection();
      await waitForRender();
      expect(mockChannel.emit).toHaveBeenCalledWith(STORY_RENDERED, 'component-two--c');
    });

    it('shows a load error when unmounting the story on screen fails', async () => {
      const error = new Error('unmount failed');
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();
      teardownrenderToCanvas.mockImplementationOnce(async () => {
        throw error;
      });
      vi.mocked(importFn).mockImplementationOnce(async () => {
        throw new Error('import failed');
      });

      mockChannel.emit.mockClear();
      preview.selectionStore.setSelection({ storyId: 'component-one--b', viewMode: 'story' });
      // @ts-expect-error Ignore protected method
      await preview.renderSelection();

      expect(logger.error).toHaveBeenCalledWith(error);
      expect(mockChannel.emit).toHaveBeenCalledWith(STORY_MISSING, 'component-one--b');
    });
  });

  describe('onSetCurrentStory', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('updates URL', async () => {
      location.search = '?id=component-one--a';
      await createAndRenderPreview();

      emitter.emit(SET_CURRENT_STORY, {
        storyId: 'component-one--b',
        viewMode: 'story',
      });
      await waitForSetCurrentStory();

      expect(history.replaceState).toHaveBeenCalledWith(
        {},
        '',
        'pathname?id=component-one--b&viewMode=story'
      );
    });

    it('emits CURRENT_STORY_WAS_SET', async () => {
      location.search = '?id=component-one--a';
      await createAndRenderPreview();

      emitter.emit(SET_CURRENT_STORY, {
        storyId: 'component-one--b',
        viewMode: 'story',
      });
      await vi.waitFor(() => {
        expect(mockChannel.emit).toHaveBeenCalledWith(CURRENT_STORY_WAS_SET, {
          storyId: 'component-one--b',
          viewMode: 'story',
        });
      });

      expect(mockChannel.emit).toHaveBeenCalledWith(CURRENT_STORY_WAS_SET, {
        storyId: 'component-one--b',
        viewMode: 'story',
      });
    });

    it('renders loading error if the story specified does not exist', async () => {
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();

      emitter.emit(SET_CURRENT_STORY, {
        storyId: 'random',
        viewMode: 'story',
      });
      await waitForSetCurrentStory();

      await waitForEvents([STORY_MISSING]);
      expect(preview.view.showErrorDisplay).toHaveBeenCalled();
      expect(mockChannel.emit).toHaveBeenCalledWith(STORY_MISSING, 'random');
    });

    describe('if called before the preview is readyd', () => {
      it('works when there was no selection specifier', async () => {
        location.search = '';
        // We intentionally are *not* awaiting here
        new PreviewWeb(importFn, getProjectAnnotations).ready();

        emitter.emit(SET_CURRENT_STORY, { storyId: 'component-one--b', viewMode: 'story' });

        await waitForEvents([STORY_RENDERED]);

        // Check we don't render the default "story missing" UI / emit the default message
        expect(mockChannel.emit).not.toHaveBeenCalledWith(STORY_MISSING);

        // We of course should emit for the selected story
        expect(mockChannel.emit).toHaveBeenCalledWith(CURRENT_STORY_WAS_SET, {
          storyId: 'component-one--b',
          viewMode: 'story',
        });
        expect(history.replaceState).toHaveBeenCalledWith(
          {},
          '',
          'pathname?id=component-one--b&viewMode=story'
        );
        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_RENDERED, 'component-one--b');
      });

      it('works when there was a selection specifier', async () => {
        location.search = '?id=component-one--a';

        const readyd = new PreviewWeb(importFn, getProjectAnnotations).ready();

        emitter.emit(SET_CURRENT_STORY, { storyId: 'component-one--b', viewMode: 'story' });

        await readyd;
        await waitForEvents([STORY_RENDERED]);

        // If we emitted CURRENT_STORY_WAS_SET for the original selection, the manager might
        // get confused, so check that we don't
        expect(mockChannel.emit).not.toHaveBeenCalledWith(CURRENT_STORY_WAS_SET, {
          storyId: 'component-one--a',
          viewMode: 'story',
        });
        // Double check this doesn't happen either
        expect(mockChannel.emit).not.toHaveBeenCalledWith(STORY_MISSING);

        expect(history.replaceState).toHaveBeenCalledWith(
          {},
          '',
          'pathname?id=component-one--b&viewMode=story'
        );
        expect(mockChannel.emit).toHaveBeenCalledWith(CURRENT_STORY_WAS_SET, {
          storyId: 'component-one--b',
          viewMode: 'story',
        });
        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_RENDERED, 'component-one--b');
      });
    });

    describe('if called on a storybook without selection', () => {
      it('sets viewMode to story by default', async () => {
        await createAndRenderPreview();

        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--b',
        });
        await waitForSetCurrentStory();

        expect(history.replaceState).toHaveBeenCalledWith(
          {},
          '',
          'pathname?id=component-one--b&viewMode=story'
        );
      });
    });

    describe('if the selection is unchanged', () => {
      it('emits STORY_UNCHANGED', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--a',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();

        await waitForEvents([STORY_UNCHANGED]);
        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_UNCHANGED, 'component-one--a');
      });

      it('does NOT call renderToCanvas', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        projectAnnotations.renderToCanvas.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--a',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();

        // The renderToCanvas would have been async so we need to wait a tick.
        await waitForQuiescence();
        expect(projectAnnotations.renderToCanvas).not.toHaveBeenCalled();
      });

      it('does NOT call renderToCanvas teardown', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        projectAnnotations.renderToCanvas.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--a',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();

        expect(teardownrenderToCanvas).not.toHaveBeenCalled();
      });

      describe('while preparing', () => {
        // For https://github.com/storybookjs/storybook/issues/17214
        it('does NOT render a second time in story mode', async () => {
          location.search = '?id=component-one--a';

          const [gate, openGate] = createGate();
          const [importedGate, openImportedGate] = createGate();
          importFn
            // @ts-expect-error (mock)
            .mockImplementationOnce(async (m) => {
              await gate;
              return importFn(m);
            })
            // @ts-expect-error (mock)
            .mockImplementationOnce(async (m) => {
              // The second time we `import()` we open the "imported" gate
              openImportedGate();
              await gate;
              return importFn(m);
            });

          const preview = new PreviewWeb(importFn, getProjectAnnotations);
          // We can't wait for the ready function, as it waits for `renderSelection()`
          // which prepares, but it does emit `CURRENT_STORY_WAS_SET` right before that
          preview.ready();
          await waitForEvents([CURRENT_STORY_WAS_SET]);

          mockChannel.emit.mockClear();
          projectAnnotations.renderToCanvas.mockClear();
          emitter.emit(SET_CURRENT_STORY, {
            storyId: 'component-one--a',
            viewMode: 'story',
          });
          await importedGate;
          // We are blocking import so this won't render yet
          expect(projectAnnotations.renderToCanvas).not.toHaveBeenCalled();

          mockChannel.emit.mockClear();
          openGate();
          await waitForRender();

          // We should only render *once*
          expect(projectAnnotations.renderToCanvas).toHaveBeenCalledTimes(1);

          // We should not show an error either
          expect(preview.view.showErrorDisplay).not.toHaveBeenCalled();
        });

        // For https://github.com/storybookjs/storybook/issues/19015
        it('does NOT render a second time in template docs mode', async () => {
          location.search = '?id=component-one--docs&viewMode=docs';

          const [gate, openGate] = createGate();
          const [importedGate, openImportedGate] = createGate();
          importFn
            // @ts-expect-error (mock)
            .mockImplementationOnce(async (m) => {
              await gate;
              return importFn(m);
            })
            // @ts-expect-error (mock)
            .mockImplementationOnce(async (m) => {
              // The second time we `import()` we open the "imported" gate
              openImportedGate();
              await gate;
              return importFn(m);
            });

          const preview = new PreviewWeb(importFn, getProjectAnnotations);
          // We can't wait for the ready function, as it waits for `renderSelection()`
          // which prepares, but it does emit `CURRENT_STORY_WAS_SET` right before that
          preview.ready();
          await waitForEvents([CURRENT_STORY_WAS_SET]);

          mockChannel.emit.mockClear();
          projectAnnotations.renderToCanvas.mockClear();
          emitter.emit(SET_CURRENT_STORY, {
            storyId: 'component-one--docs',
            viewMode: 'docs',
          });
          await importedGate;
          // We are blocking import so this won't render yet
          expect(docsRenderer.render).not.toHaveBeenCalled();

          mockChannel.emit.mockClear();
          openGate();
          await waitForRender();

          // We should only render *once*
          expect(docsRenderer.render).toHaveBeenCalledTimes(1);

          // We should not show an error either
          expect(preview.view.showErrorDisplay).not.toHaveBeenCalled();
        });

        it('does NOT render a second time in mdx docs mode', async () => {
          location.search = '?id=introduction--docs&viewMode=docs';

          const [gate, openGate] = createGate();
          const [importedGate, openImportedGate] = createGate();
          importFn
            // @ts-expect-error (mock)
            .mockImplementationOnce(async (m) => {
              await gate;
              return importFn(m);
            })
            // @ts-expect-error (mock)
            .mockImplementationOnce(async (m) => {
              // The second time we `import()` we open the "imported" gate
              openImportedGate();
              await gate;
              return importFn(m);
            });

          const preview = new PreviewWeb(importFn, getProjectAnnotations);
          // We can't wait for the ready function, as it waits for `renderSelection()`
          // which prepares, but it does emit `CURRENT_STORY_WAS_SET` right before that
          preview.ready();
          await waitForEvents([CURRENT_STORY_WAS_SET]);

          mockChannel.emit.mockClear();
          projectAnnotations.renderToCanvas.mockClear();
          emitter.emit(SET_CURRENT_STORY, {
            storyId: 'introduction--docs',
            viewMode: 'docs',
          });
          await importedGate;
          // We are blocking import so this won't render yet
          expect(docsRenderer.render).not.toHaveBeenCalled();

          mockChannel.emit.mockClear();
          openGate();
          await waitForRender();

          // We should only render *once*
          expect(docsRenderer.render).toHaveBeenCalledTimes(1);

          // We should not show an error either
          expect(preview.view.showErrorDisplay).not.toHaveBeenCalled();
        });
      });
    });

    describe('when changing story in story viewMode', () => {
      it('calls renderToCanvas teardown', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        projectAnnotations.renderToCanvas.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--b',
          viewMode: 'story',
        });

        await vi.waitFor(() => {
          expect(teardownrenderToCanvas).toHaveBeenCalled();
        });
      });

      it('updates URL', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--b',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();

        expect(history.replaceState).toHaveBeenCalledWith(
          {},
          '',
          'pathname?id=component-one--b&viewMode=story'
        );
      });

      it('renders preparing state', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--b',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();

        expect(preview.view.showPreparingStory).toHaveBeenCalled();
      });

      it('emits STORY_CHANGED', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--b',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();

        await waitForEvents([STORY_CHANGED]);
        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_CHANGED, 'component-one--b');
      });

      it('emits STORY_PREPARED', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--b',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();

        await waitForEvents([STORY_PREPARED]);
        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_PREPARED, {
          id: 'component-one--b',
          parameters: expect.objectContaining({
            __isArgsStory: false,
            docs: expect.any(Object),
            fileName: './src/ComponentOne.stories.js',
          }),
          initialArgs: { foo: 'b', one: 1 },
          argTypes: {
            foo: { name: 'foo', type: { name: 'string' } },
            one: { name: 'one', type: { name: 'string' }, mapping: { 1: 'mapped-1' } },
          },
          args: { foo: 'b', one: 1 },
        });
      });

      it('emits GLOBALS_UPDATED with initial global values', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--b',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();

        await waitForEvents([GLOBALS_UPDATED]);
        expect(mockChannel.emit).toHaveBeenCalledWith(GLOBALS_UPDATED, {
          initialGlobals: expect.objectContaining({ a: 'b' }),
          userGlobals: expect.objectContaining({ a: 'b' }),
          storyGlobals: expect.objectContaining({}),
          globals: expect.objectContaining({ a: 'b' }),
        });
      });

      describe('if the story sets globals', () => {
        it('emits GLOBALS_UPDATED with overridden storyGlobals', async () => {
          location.search = '?id=component-one--a';
          const newImportFn = vi.fn(async (path) => {
            if (path === './src/ComponentOne.stories.js') {
              return {
                ...componentOneExports,
                b: { ...componentOneExports.b, globals: { a: 'c' } },
              };
            }
            return importFn(path);
          });

          await createAndRenderPreview({ importFn: newImportFn });
          mockChannel.emit.mockClear();
          emitter.emit(SET_CURRENT_STORY, {
            storyId: 'component-one--b',
            viewMode: 'story',
          });
          await waitForSetCurrentStory();

          await waitForEvents([GLOBALS_UPDATED]);
          expect(mockChannel.emit).toHaveBeenCalledWith(GLOBALS_UPDATED, {
            initialGlobals: expect.objectContaining({ a: 'b' }),
            userGlobals: expect.objectContaining({ a: 'b' }),
            storyGlobals: expect.objectContaining({ a: 'c' }),
            globals: expect.objectContaining({ a: 'c' }),
          });
        });
      });

      it('applies loaders with story context', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--b',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();

        await waitForRender();
        expect(componentOneExports.default.loaders[0]).toHaveBeenCalledWith(
          expect.objectContaining({
            id: 'component-one--b',
            parameters: expect.objectContaining({
              __isArgsStory: false,
              docs: expect.any(Object),
              fileName: './src/ComponentOne.stories.js',
            }),
            initialArgs: { foo: 'b', one: 1 },
            args: { foo: 'b', one: 'mapped-1' },
          })
        );
      });

      it('passes loaded context to renderToCanvas', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--b',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();
        await waitForRender();

        expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
          expect.objectContaining({
            forceRemount: true,
            storyContext: expect.objectContaining({
              id: 'component-one--b',
              parameters: expect.objectContaining({
                __isArgsStory: false,
                docs: expect.any(Object),
                fileName: './src/ComponentOne.stories.js',
              }),
              globals: expect.objectContaining({ a: 'b' }),
              initialArgs: { foo: 'b', one: 1 },
              argTypes: {
                foo: { name: 'foo', type: { name: 'string' } },
                one: { name: 'one', type: { name: 'string' }, mapping: { 1: 'mapped-1' } },
              },
              args: { foo: 'b', one: 'mapped-1' },
              loaded: { l: 7 },
            }),
          }),
          'story-element'
        );
      });

      it('renders exception if renderToCanvas throws', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        const error = new Error('error');
        projectAnnotations.renderToCanvas.mockImplementation(() => {
          throw error;
        });

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--b',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();
        await waitForRender();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_THREW_EXCEPTION, serializeError(error));
        expect(preview.view.showErrorDisplay).toHaveBeenCalledWith(error);
      });

      it('renders error if the story calls showError', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        const error = { title: 'title', description: 'description' };
        projectAnnotations.renderToCanvas.mockImplementation((context) => context.showError(error));

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--b',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();
        await waitForRender();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_ERRORED, error);
        expect(preview.view.showErrorDisplay).toHaveBeenCalledWith({
          message: error.title,
          stack: error.description,
        });
      });

      it('renders exception if the story calls showException', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        const error = new Error('error');
        projectAnnotations.renderToCanvas.mockImplementation((context) =>
          context.showException(error)
        );

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--b',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();
        await waitForRender();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_THREW_EXCEPTION, serializeError(error));
        expect(preview.view.showErrorDisplay).toHaveBeenCalledWith(error);
      });

      it('executes playFunction', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--b',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();
        await waitForRender();

        expect(componentOneExports.b.play).toHaveBeenCalled();
      });

      it('emits STORY_RENDERED', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--b',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();
        await waitForRender();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_RENDERED, 'component-one--b');
      });

      it('retains any arg changes', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(UPDATE_STORY_ARGS, {
          storyId: 'component-one--a',
          updatedArgs: { foo: 'updated' },
        });
        await waitForRender();
        expect(
          // @ts-expect-error Ignore protected property
          (preview.storyStoreValue as StoryStore<Renderer>)?.args.get('component-one--a')
        ).toEqual({
          foo: 'updated',
          one: 1,
        });

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--b',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();
        await waitForRender();
        expect(
          // @ts-expect-error Ignore protected property
          (preview.storyStoreValue as StoryStore<Renderer>)?.args.get('component-one--a')
        ).toEqual({
          foo: 'updated',
          one: 1,
        });

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--a',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();
        await waitForRender();
        expect(
          // @ts-expect-error Ignore protected property
          (preview.storyStoreValue as StoryStore<Renderer>)?.args.get('component-one--a')
        ).toEqual({
          foo: 'updated',
          one: 1,
        });
      });

      describe('while story is still rendering', () => {
        let originalLocation = window.location;
        beforeEach(() => {
          originalLocation = window.location;
          delete (window as Partial<Window>).location;
          // eslint-disable-next-line @typescript-eslint/ban-ts-comment
          // @ts-ignore-error
          window.location = { ...originalLocation, reload: vi.fn() };
        });

        afterEach(() => {
          delete (window as Partial<Window>).location;
          // eslint-disable-next-line @typescript-eslint/ban-ts-comment
          // @ts-ignore-error
          window.location = { ...originalLocation, reload: originalLocation.reload };
        });

        it('aborts render for initial story', async () => {
          const [gate, openGate] = createGate();

          location.search = '?id=component-one--a';
          projectAnnotations.renderToCanvas.mockImplementation(async () => gate);
          await new PreviewWeb(importFn, getProjectAnnotations).ready();
          await waitForRenderPhase('rendering');

          mockChannel.emit.mockClear();
          emitter.emit(SET_CURRENT_STORY, {
            storyId: 'component-one--b',
            viewMode: 'story',
          });
          await waitForSetCurrentStory();

          // Now let the renderToCanvas call resolve
          openGate();
          await waitForRenderPhase('aborted');
          await waitForSetCurrentStory();

          await waitForRenderPhase('rendering');
          expect(projectAnnotations.renderToCanvas).toHaveBeenCalledTimes(2);

          await waitForRenderPhase('playing');
          expect(componentOneExports.a.play).not.toHaveBeenCalled();
          expect(componentOneExports.b.play).toHaveBeenCalled();

          await waitForRenderPhase('completed');
          expect(mockChannel.emit).not.toHaveBeenCalledWith(STORY_RENDERED, 'component-one--a');
          expect(mockChannel.emit).toHaveBeenCalledWith(STORY_RENDERED, 'component-one--b');

          await waitForQuiescence();
        });

        it('aborts play function for initial story', async () => {
          const [gate, openGate] = createGate();
          componentOneExports.a.play.mockImplementationOnce(async () => gate);

          location.search = '?id=component-one--a';
          await new PreviewWeb(importFn, getProjectAnnotations).ready();
          await waitForRenderPhase('playing');

          expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
            expect.objectContaining({
              forceRemount: true,
              storyContext: expect.objectContaining({
                id: 'component-one--a',
                loaded: { l: 7 },
              }),
            }),
            'story-element'
          );

          mockChannel.emit.mockClear();
          emitter.emit(SET_CURRENT_STORY, {
            storyId: 'component-one--b',
            viewMode: 'story',
          });
          await waitForSetCurrentStory();

          // Now let the playFunction call resolve
          openGate();
          await waitForRenderPhase('aborted');
          await waitForSetCurrentStory();

          await waitForRenderPhase('rendering');
          expect(mockChannel.emit).toHaveBeenCalledWith(STORY_CHANGED, 'component-one--b');
          expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
            expect.objectContaining({
              forceRemount: true,
              storyContext: expect.objectContaining({
                id: 'component-one--b',
                loaded: { l: 7 },
              }),
            }),
            'story-element'
          );

          await waitForRenderPhase('playing');
          await waitForRenderPhase('completed');
          expect(mockChannel.emit).toHaveBeenCalledWith(STORY_RENDERED, 'component-one--b');

          // Final story rendered is not emitted for the first story
          await waitForQuiescence();
          expect(mockChannel.emit).not.toHaveBeenCalledWith(STORY_RENDERED, 'component-one--a');
        });

        it('reloads page if playFunction fails to abort in time', async () => {
          const [gate] = createGate();
          componentOneExports.a.play.mockImplementationOnce(async () => gate);

          location.search = '?id=component-one--a';
          await new PreviewWeb(importFn, getProjectAnnotations).ready();
          await waitForRenderPhase('playing');

          expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
            expect.objectContaining({
              forceRemount: true,
              storyContext: expect.objectContaining({
                id: 'component-one--a',
                loaded: { l: 7 },
              }),
            }),
            'story-element'
          );

          mockChannel.emit.mockClear();
          emitter.emit(SET_CURRENT_STORY, {
            storyId: 'component-one--b',
            viewMode: 'story',
          });

          await vi.waitFor(() => {
            expect(window.location.reload).toHaveBeenCalled();
          });
          expect(window.location.reload).toHaveBeenCalled();
          expect(mockChannel.emit).not.toHaveBeenCalledWith(STORY_CHANGED, 'component-one--b');
          expect(projectAnnotations.renderToCanvas).not.toHaveBeenCalledWith(
            expect.objectContaining({
              storyContext: expect.objectContaining({ id: 'component-one--b' }),
            }),
            undefined
          );
        });
      });
    });

    describe('when changing from story viewMode to docs', () => {
      it('emits DOCS_PREPARED', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--docs',
          viewMode: 'docs',
        });
        await waitForSetCurrentStory();
        await waitForRender();

        expect(mockChannel.emit).toHaveBeenCalledWith(DOCS_PREPARED, {
          id: 'component-one--docs',
          parameters: expect.objectContaining({
            docs: expect.any(Object),
            fileName: './src/ComponentOne.stories.js',
          }),
        });
      });

      it('calls renderToCanvas teardown', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--docs',
          viewMode: 'docs',
        });
        await vi.waitFor(() => {
          expect(teardownrenderToCanvas).toHaveBeenCalled();
        });
      });

      it('updates URL', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--docs',
          viewMode: 'docs',
        });
        await waitForSetCurrentStory();

        expect(history.replaceState).toHaveBeenCalledWith(
          {},
          '',
          'pathname?id=component-one--docs&viewMode=docs'
        );
      });

      it('renders preparing state', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--docs',
          viewMode: 'docs',
        });
        await vi.waitFor(() => {
          expect(preview.view.showPreparingDocs).toHaveBeenCalled();
        });
      });

      it('emits STORY_CHANGED', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--docs',
          viewMode: 'docs',
        });
        await waitForSetCurrentStory();

        await waitForEvents([STORY_CHANGED]);
        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_CHANGED, 'component-one--docs');
      });

      it('calls view.prepareForDocs', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--docs',
          viewMode: 'docs',
        });
        await waitForSetCurrentStory();
        await waitForRender();

        expect(preview.view.prepareForDocs).toHaveBeenCalled();
      });

      it('render the docs container with the correct context, template render', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--docs',
          viewMode: 'docs',
        });
        await waitForSetCurrentStory();
        await waitForRender();

        expect(docsRenderer.render).toHaveBeenCalled();
        expect(docsRenderer.render.mock.calls[0][0].storyById()).toMatchObject({
          id: 'component-one--a',
        });
      });

      it('emits DOCS_RENDERED', async () => {
        location.search = '?id=component-one--a';
        await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--docs',
          viewMode: 'docs',
        });
        await waitForSetCurrentStory();
        await waitForRender();

        expect(mockChannel.emit).toHaveBeenCalledWith(DOCS_RENDERED, 'component-one--docs');
      });
    });

    describe('when changing from docs viewMode to story', () => {
      it('unmounts docs', async () => {
        location.search = '?id=component-one--docs&viewMode=docs';
        await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--a',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();
        await waitForRender();

        expect(docsRenderer.unmount).toHaveBeenCalled();
      });

      it('unmounts docs when the story comes after a missing story', async () => {
        location.search = '?id=component-one--docs&viewMode=docs';
        await createAndRenderPreview();

        emitter.emit(SET_CURRENT_STORY, { storyId: 'component-one--missing', viewMode: 'story' });
        await waitForEvents([STORY_MISSING]);

        docsRenderer.unmount.mockClear();
        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, { storyId: 'component-one--a', viewMode: 'story' });
        await waitForSetCurrentStory();
        await waitForRender();

        expect(docsRenderer.unmount).toHaveBeenCalledWith('docs-element');
      });

      // this test seems to somehow affect the test above, I re-ordered them to get it green, but someone should look into this
      it('updates URL', async () => {
        location.search = '?id=component-one--docs&viewMode=docs';
        await createAndRenderPreview();

        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--a',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();

        expect(history.replaceState).toHaveBeenCalledWith(
          {},
          '',
          'pathname?id=component-one--a&viewMode=story'
        );
      });

      // NOTE: I am not sure this entirely makes sense but this is the behaviour from 6.3
      it('emits STORY_CHANGED', async () => {
        location.search = '?id=component-one--docs&viewMode=docs';
        await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--a',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();

        await waitForEvents([STORY_CHANGED]);
        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_CHANGED, 'component-one--a');
      });

      it('calls view.prepareForStory', async () => {
        location.search = '?id=component-one--docs&viewMode=docs';
        const preview = await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--a',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();
        await waitForRender();

        expect(preview.view.prepareForStory).toHaveBeenCalledWith(
          expect.objectContaining({
            id: 'component-one--a',
          }),
          { scrollReset: true }
        );
      });

      it('emits STORY_PREPARED', async () => {
        location.search = '?id=component-one--docs&viewMode=docs';
        await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--a',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();

        await waitForEvents([STORY_PREPARED]);
        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_PREPARED, {
          id: 'component-one--a',
          parameters: expect.objectContaining({
            __isArgsStory: false,
            docs: expect.any(Object),
            fileName: './src/ComponentOne.stories.js',
          }),
          initialArgs: { foo: 'a', one: 1 },
          argTypes: {
            foo: { name: 'foo', type: { name: 'string' } },
            one: { name: 'one', type: { name: 'string' }, mapping: { 1: 'mapped-1' } },
          },
          args: { foo: 'a', one: 1 },
        });
      });

      it('applies loaders with story context', async () => {
        location.search = '?id=component-one--docs&viewMode=docs';
        await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--a',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();

        await waitForRender();
        expect(componentOneExports.default.loaders[0]).toHaveBeenCalledWith(
          expect.objectContaining({
            id: 'component-one--a',
            parameters: expect.objectContaining({
              __isArgsStory: false,
              docs: expect.any(Object),
              fileName: './src/ComponentOne.stories.js',
            }),
            initialArgs: { foo: 'a', one: 1 },
            args: { foo: 'a', one: 'mapped-1' },
          })
        );
      });

      it('passes loaded context to renderToCanvas', async () => {
        location.search = '?id=component-one--docs&viewMode=docs';
        await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--a',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();
        await waitForRender();

        expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
          expect.objectContaining({
            forceRemount: true,
            storyContext: expect.objectContaining({
              id: 'component-one--a',
              parameters: expect.objectContaining({
                __isArgsStory: false,
                docs: expect.any(Object),
                fileName: './src/ComponentOne.stories.js',
              }),
              globals: expect.objectContaining({ a: 'b' }),
              initialArgs: { foo: 'a', one: 1 },
              argTypes: {
                foo: { name: 'foo', type: { name: 'string' } },
                one: { name: 'one', type: { name: 'string' }, mapping: { 1: 'mapped-1' } },
              },
              args: { foo: 'a', one: 'mapped-1' },
              loaded: { l: 7 },
            }),
          }),
          'story-element'
        );
      });

      it('renders exception if renderToCanvas throws', async () => {
        location.search = '?id=component-one--docs&viewMode=docs';
        const preview = await createAndRenderPreview();

        const error = new Error('error');
        projectAnnotations.renderToCanvas.mockImplementation(() => {
          throw error;
        });

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--a',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();
        await waitForRender();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_THREW_EXCEPTION, serializeError(error));
        expect(preview.view.showErrorDisplay).toHaveBeenCalledWith(error);
      });

      it('renders error if the story calls showError', async () => {
        const error = { title: 'title', description: 'description' };
        projectAnnotations.renderToCanvas.mockImplementation((context) => context.showError(error));

        location.search = '?id=component-one--docs&viewMode=docs';
        const preview = await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--a',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();
        await waitForRender();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_ERRORED, error);
        expect(preview.view.showErrorDisplay).toHaveBeenCalledWith({
          message: error.title,
          stack: error.description,
        });
      });

      it('renders exception if the story calls showException', async () => {
        const error = new Error('error');
        projectAnnotations.renderToCanvas.mockImplementation((context) =>
          context.showException(error)
        );

        location.search = '?id=component-one--docs&viewMode=docs';
        const preview = await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--a',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();
        await waitForRender();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_THREW_EXCEPTION, serializeError(error));
        expect(preview.view.showErrorDisplay).toHaveBeenCalledWith(error);
      });

      it('executes playFunction', async () => {
        location.search = '?id=component-one--docs&viewMode=docs';
        await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--a',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();
        await waitForRender();

        expect(componentOneExports.a.play).toHaveBeenCalled();
      });

      it('emits STORY_RENDERED', async () => {
        location.search = '?id=component-one--docs&viewMode=docs';
        await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--a',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();
        await waitForRender();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_RENDERED, 'component-one--a');
      });
    });
  });

  describe('onStoriesChanged', () => {
    describe('if stories.json endpoint 500s initially', () => {
      it('recovers and renders the story', async () => {
        location.search = '?id=component-one--a';
        const err = new Error('sort error');
        mockFetchResult = { status: 500, text: async () => err.toString() };

        const preview = new PreviewWeb(importFn, getProjectAnnotations);
        await expect(preview.ready()).rejects.toThrow('sort error');

        expect(preview.view.showErrorDisplay).toHaveBeenCalled();
        expect(mockChannel.emit).toHaveBeenCalledWith(CONFIG_ERROR, expect.any(Error));

        mockChannel.emit.mockClear();
        mockFetchResult = { status: 200, json: mockStoryIndex, text: () => 'error text' };
        preview.onStoryIndexChanged();
        await waitForRender();
        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_RENDERED, 'component-one--a');
      });

      it('sets story args from the URL', async () => {
        location.search = '?id=component-one--a&args=foo:url';
        const err = new Error('sort error');
        mockFetchResult = { status: 500, text: async () => err.toString() };

        const preview = new PreviewWeb(importFn, getProjectAnnotations);
        await expect(preview.ready()).rejects.toThrow('sort error');

        expect(preview.view.showErrorDisplay).toHaveBeenCalled();
        expect(mockChannel.emit).toHaveBeenCalledWith(CONFIG_ERROR, expect.any(Error));

        mockChannel.emit.mockClear();
        mockFetchResult = { status: 200, json: mockStoryIndex, text: () => 'error text' };
        preview.onStoryIndexChanged();
        await waitForRender();
        expect(
          // @ts-expect-error Ignore protected property
          (preview.storyStoreValue as StoryStore<Renderer>)?.args.get('component-one--a')
        ).toEqual({
          foo: 'url',
          one: 1,
        });
      });
    });

    describe('if called twice simultaneously', () => {
      it('does not render a superseded selection when the previous teardown is slow', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();
        const [teardownGate, openTeardownGate] = createGate();
        const [teardownStartedGate, openTeardownStartedGate] = createGate();
        const [importGate, openImportGate] = createGate();
        const [importStartedGate, openImportStartedGate] = createGate();
        const newComponentOneExports = toMerged(componentOneExports, {
          a: { args: { foo: 'first update' } },
        });
        const finalComponentOneExports = toMerged(componentOneExports, {
          a: { args: { foo: 'final update' } },
        });
        const newImportFn = vi.fn(async (path) =>
          path === './src/ComponentOne.stories.js' ? newComponentOneExports : importFn(path)
        );
        const newImportFn2 = vi.fn(async (path) => {
          openImportStartedGate();
          await importGate;
          return path === './src/ComponentOne.stories.js'
            ? finalComponentOneExports
            : importFn(path);
        });
        const cleanupStory = vi
          // @ts-expect-error Ignore protected property
          .spyOn(preview.storyStoreValue as StoryStore<Renderer>, 'cleanupStory')
          .mockImplementationOnce(async () => {
            openTeardownStartedGate();
            await teardownGate;
          });
        const onUnhandledRejection = vi.fn();
        process.on('unhandledRejection', onUnhandledRejection);

        try {
          mockChannel.emit.mockClear();
          projectAnnotations.renderToCanvas.mockClear();
          const firstUpdate = preview.onStoriesChanged({ importFn: newImportFn });
          await teardownStartedGate;
          const finalUpdate = preview.onStoriesChanged({ importFn: newImportFn2 });
          await importStartedGate;

          openTeardownGate();
          await firstUpdate;
          openImportGate();
          await finalUpdate;
          await waitForRender();
          await new Promise((resolve) => setTimeout(resolve, 0));

          expect(onUnhandledRejection).not.toHaveBeenCalled();
          expect(projectAnnotations.renderToCanvas).toHaveBeenCalledTimes(1);
          expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
            expect.objectContaining({
              storyContext: expect.objectContaining({
                id: 'component-one--a',
                initialArgs: expect.objectContaining({ foo: 'final update' }),
              }),
            }),
            'story-element'
          );
          expect(preview.storyRenders.length).toEqual(1);
          expect(preview.currentRender?.isPreparing()).toBe(false);
        } finally {
          openTeardownGate();
          openImportGate();
          cleanupStory.mockRestore();
          process.off('unhandledRejection', onUnhandledRejection);
        }
      });

      it('does not get renders confused', async () => {
        const [blockImportFnGate, openBlockImportFnGate] = createGate();
        const [importFnCalledGate, openImportFnCalledGate] = createGate();
        const newImportFn = vi.fn(async (path) => {
          openImportFnCalledGate();
          await blockImportFnGate;
          return importFn(path);
        });

        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();
        mockChannel.emit.mockClear();

        preview.onStoriesChanged({ importFn: newImportFn });
        await importFnCalledGate;
        preview.onStoriesChanged({ importFn });

        openBlockImportFnGate();
        await waitForRender();

        expect(preview.storyRenders.length).toEqual(1);
      });

      it('renders the second importFn', async () => {
        const [importGate, openImportGate] = createGate();
        const [importedGate, openImportedGate] = createGate();
        const secondImportFn = vi.fn(async (path) => {
          openImportedGate();
          await importGate;
          return importFn(path);
        });

        const thirdImportFn = vi.fn(async (path) => {
          openImportedGate();
          await importGate;
          return importFn(path);
        });

        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();
        mockChannel.emit.mockClear();

        preview.onStoriesChanged({ importFn: secondImportFn });
        await importedGate;
        preview.onStoriesChanged({ importFn: thirdImportFn });

        openImportGate();
        await waitForRender();

        expect(thirdImportFn).toHaveBeenCalled();
      });
    });

    describe('when the current story changes', () => {
      const newComponentOneExports = toMerged(componentOneExports, {
        a: { args: { foo: 'edited' } },
      });
      const newImportFn = vi.fn(async (path) => {
        return path === './src/ComponentOne.stories.js'
          ? newComponentOneExports
          : componentTwoExports;
      });

      // Regression test for https://github.com/storybookjs/storybook/issues/22057. The outgoing
      // render must keep its DOM mounted until the new render replaces it in place; unmounting
      // it first collapses the document and loses the user's scroll position.
      it('does NOT call renderToCanvas teardown (the DOM is replaced by the new render)', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();
        mockChannel.emit.mockClear();

        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForRender();

        expect(teardownrenderToCanvas).not.toHaveBeenCalled();
      });

      // Also part of https://github.com/storybookjs/storybook/issues/22057: the delayed
      // "preparing" spinner hides the whole document when it fires, which equally collapses
      // the document and loses the scroll position mid-re-render.
      it('does NOT show the preparing spinner (previous content stays visible)', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();
        vi.mocked(preview.view.showPreparingStory).mockClear();
        mockChannel.emit.mockClear();

        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForRender();

        expect(preview.view.showPreparingStory).not.toHaveBeenCalled();
      });

      it('does not emit STORY_UNCHANGED', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();
        mockChannel.emit.mockClear();

        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForRender();

        expect(mockChannel.emit).not.toHaveBeenCalledWith(STORY_UNCHANGED, 'component-one--a');
      });

      it('does not emit STORY_CHANGED', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();
        mockChannel.emit.mockClear();

        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForRender();

        expect(mockChannel.emit).not.toHaveBeenCalledWith(STORY_CHANGED, 'component-one--a');
      });

      it('emits STORY_PREPARED with new annotations', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();
        mockChannel.emit.mockClear();

        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForRender();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_PREPARED, {
          id: 'component-one--a',
          parameters: expect.objectContaining({
            __isArgsStory: false,
            docs: expect.any(Object),
            fileName: './src/ComponentOne.stories.js',
          }),
          initialArgs: { foo: 'edited', one: 1 },
          argTypes: {
            foo: { name: 'foo', type: { name: 'string' } },
            one: { name: 'one', type: { name: 'string' }, mapping: { 1: 'mapped-1' } },
          },
          args: { foo: 'edited', one: 1 },
        });
      });

      it('applies loaders with story context', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        mockChannel.emit.mockClear();
        componentOneExports.default.loaders[0].mockClear();
        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForRender();

        expect(componentOneExports.default.loaders[0]).toHaveBeenCalledWith(
          expect.objectContaining({
            id: 'component-one--a',
            parameters: {
              __isArgsStory: false,
              docs: expect.any(Object),
              backgrounds: expect.any(Object),
              fileName: './src/ComponentOne.stories.js',
              throwPlayFunctionExceptions: false,
            },
            initialArgs: { foo: 'edited', one: 1 },
            args: { foo: 'edited', one: 'mapped-1' },
          })
        );
      });

      it('passes loaded context to renderToCanvas', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        mockChannel.emit.mockClear();
        projectAnnotations.renderToCanvas.mockClear();
        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForRender();

        expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
          expect.objectContaining({
            forceRemount: true,
            storyContext: expect.objectContaining({
              id: 'component-one--a',
              parameters: {
                __isArgsStory: false,
                docs: expect.any(Object),
                backgrounds: expect.any(Object),
                fileName: './src/ComponentOne.stories.js',
                throwPlayFunctionExceptions: false,
              },
              globals: expect.objectContaining({ a: 'b' }),
              initialArgs: { foo: 'edited', one: 1 },
              argTypes: {
                foo: { name: 'foo', type: { name: 'string' } },
                one: { name: 'one', type: { name: 'string' }, mapping: { 1: 'mapped-1' } },
              },
              args: { foo: 'edited', one: 'mapped-1' },
              loaded: { l: 7 },
            }),
          }),
          'story-element'
        );
      });

      it('retains the same delta to the args', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        mockChannel.emit.mockClear();
        emitter.emit(UPDATE_STORY_ARGS, {
          storyId: 'component-one--a',
          updatedArgs: { foo: 'updated' },
        });
        await waitForRender();

        mockChannel.emit.mockClear();
        projectAnnotations.renderToCanvas.mockClear();
        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForRender();

        expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
          expect.objectContaining({
            forceRemount: true,
            storyContext: expect.objectContaining({
              id: 'component-one--a',
              args: { foo: 'updated', one: 'mapped-1' },
            }),
          }),
          'story-element'
        );
      });

      it('renders exception if renderToCanvas throws', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        const error = new Error('error');
        projectAnnotations.renderToCanvas.mockImplementation(() => {
          throw error;
        });

        mockChannel.emit.mockClear();
        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForRender();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_THREW_EXCEPTION, serializeError(error));
        expect(preview.view.showErrorDisplay).toHaveBeenCalledWith(error);
      });

      it('renders error if the story calls showError', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        const error = { title: 'title', description: 'description' };
        projectAnnotations.renderToCanvas.mockImplementation((context) => context.showError(error));

        mockChannel.emit.mockClear();
        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForRender();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_ERRORED, error);
        expect(preview.view.showErrorDisplay).toHaveBeenCalledWith({
          message: error.title,
          stack: error.description,
        });
      });

      it('renders exception if the story calls showException', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        const error = new Error('error');
        projectAnnotations.renderToCanvas.mockImplementation((context) =>
          context.showException(error)
        );

        mockChannel.emit.mockClear();
        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForRender();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_THREW_EXCEPTION, serializeError(error));
        expect(preview.view.showErrorDisplay).toHaveBeenCalledWith(error);
      });

      it('executes playFunction', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        mockChannel.emit.mockClear();
        componentOneExports.a.play.mockClear();
        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForRender();

        expect(componentOneExports.a.play).toHaveBeenCalled();
      });

      it('emits STORY_RENDERED', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        mockChannel.emit.mockClear();
        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForRender();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_RENDERED, 'component-one--a');
      });

      // Regression test for https://github.com/storybookjs/storybook/issues/22057. The HMR
      // re-render must pass scrollReset: false so the user's scroll position is preserved.
      it('calls view.prepareForStory with scrollReset: false to preserve scroll on HMR', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        mockChannel.emit.mockClear();
        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForRender();

        expect(preview.view.prepareForStory).toHaveBeenLastCalledWith(
          expect.objectContaining({ id: 'component-one--a' }),
          { scrollReset: false }
        );
      });
    });

    describe('when the current story changes importPath', () => {
      const newImportFn = vi.fn(async (path) => ({ ...componentOneExports }));

      const newStoryIndex = {
        v: 5,
        entries: {
          ...storyIndex.entries,
          'component-one--a': {
            ...storyIndex.entries['component-one--a'],
            importPath: './src/ComponentOne-new.stories.js',
          },
        },
      };
      beforeEach(() => {
        newImportFn.mockClear();
      });

      it('re-imports the component', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        mockChannel.emit.mockClear();
        preview.onStoriesChanged({ importFn: newImportFn, storyIndex: newStoryIndex });
        await waitForRender();

        expect(newImportFn).toHaveBeenCalledWith('./src/ComponentOne-new.stories.js');
      });

      describe('if it was previously rendered', () => {
        beforeEach(() => {
          vi.useFakeTimers();
        });
        afterEach(() => {
          vi.useRealTimers();
        });
        it('is reloaded when it is re-selected', async () => {
          location.search = '?id=component-one--a';
          const preview = await createAndRenderPreview();

          mockChannel.emit.mockClear();
          emitter.emit(SET_CURRENT_STORY, {
            storyId: 'component-one--b',
            viewMode: 'story',
          });
          await waitForSetCurrentStory();
          await waitForRender();

          preview.onStoriesChanged({ importFn: newImportFn, storyIndex: newStoryIndex });

          mockChannel.emit.mockClear();
          emitter.emit(SET_CURRENT_STORY, {
            storyId: 'component-one--a',
            viewMode: 'story',
          });
          await waitForSetCurrentStory();
          await waitForRender();
          expect(newImportFn).toHaveBeenCalledWith('./src/ComponentOne-new.stories.js');
        });
      });
    });

    describe('when the current story has not changed', () => {
      const newComponentTwoExports = { ...componentTwoExports };
      const newImportFn = vi.fn(async (path) => {
        return path === './src/ComponentOne.stories.js'
          ? componentOneExports
          : newComponentTwoExports;
      });

      it('does NOT call renderToCanvas teardown', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        mockChannel.emit.mockClear();
        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForEvents([STORY_UNCHANGED]);

        expect(teardownrenderToCanvas).not.toHaveBeenCalled();
      });

      it('emits STORY_UNCHANGED', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        mockChannel.emit.mockClear();
        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForEvents([STORY_UNCHANGED]);

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_UNCHANGED, 'component-one--a');
        expect(mockChannel.emit).not.toHaveBeenCalledWith(STORY_CHANGED, 'component-one--a');
      });

      it('clears preparing state', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        vi.mocked(preview.view.showMain).mockClear();
        mockChannel.emit.mockClear();
        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForEvents([STORY_UNCHANGED]);

        expect(preview.view.showMain).toHaveBeenCalled();
      });

      it('does not re-render the story', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        mockChannel.emit.mockClear();
        projectAnnotations.renderToCanvas.mockClear();
        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForQuiescence();

        expect(projectAnnotations.renderToCanvas).not.toHaveBeenCalled();
        expect(mockChannel.emit).not.toHaveBeenCalledWith(STORY_RENDERED, 'component-one--a');
      });
    });

    describe('when another (not current) story changes', () => {
      beforeEach(() => {
        vi.useFakeTimers();
      });
      afterEach(() => {
        vi.useRealTimers();
      });
      const newComponentOneExports = toMerged(componentOneExports, {
        a: { args: { bar: 'edited' }, argTypes: { bar: { type: { name: 'string' } } } },
      });
      const newImportFn = vi.fn(async (path) => {
        return path === './src/ComponentOne.stories.js'
          ? newComponentOneExports
          : componentTwoExports;
      });
      it('retains the same delta to the args', async () => {
        // Start at Story A
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        // Change A's args
        mockChannel.emit.mockClear();
        emitter.emit(UPDATE_STORY_ARGS, {
          storyId: 'component-one--a',
          updatedArgs: { foo: 'updated' },
        });
        await waitForRender();

        // Change to story B
        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--b',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();
        await waitForRender();
        expect(
          // @ts-expect-error Ignore protected property
          (preview.storyStoreValue as StoryStore<Renderer>)?.args.get('component-one--a')
        ).toEqual({
          foo: 'updated',
          one: 1,
        });

        // Update story A's args via HMR
        mockChannel.emit.mockClear();
        projectAnnotations.renderToCanvas.mockClear();
        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForRender();

        // Change back to Story A
        mockChannel.emit.mockClear();
        emitter.emit(SET_CURRENT_STORY, {
          storyId: 'component-one--a',
          viewMode: 'story',
        });
        await waitForSetCurrentStory();
        await waitForRender();
        expect(
          // @ts-expect-error Ignore protected property
          (preview.storyStoreValue as StoryStore<Renderer>)?.args.get('component-one--a')
        ).toEqual({
          foo: 'updated',
          bar: 'edited',
          one: 1,
        });

        expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
          expect.objectContaining({
            forceRemount: true,
            storyContext: expect.objectContaining({
              id: 'component-one--a',
              args: { foo: 'updated', bar: 'edited', one: 'mapped-1' },
            }),
          }),
          'story-element'
        );
      });
    });

    describe('if the story no longer exists', () => {
      const { a, ...componentOneExportsWithoutA } = componentOneExports;
      const newImportFn = vi.fn(async (path) => {
        return path === './src/ComponentOne.stories.js'
          ? componentOneExportsWithoutA
          : componentTwoExports;
      });

      const newStoryIndex = {
        v: 5,
        entries: {
          'component-one--b': storyIndex.entries['component-one--b'],
        },
      };

      it('calls renderToCanvas teardown', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        mockChannel.emit.mockClear();
        preview.onStoriesChanged({ importFn: newImportFn, storyIndex: newStoryIndex });
        await waitForEvents([STORY_MISSING]);

        expect(teardownrenderToCanvas).toHaveBeenCalled();
      });

      it('renders loading error', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        mockChannel.emit.mockClear();
        preview.onStoriesChanged({ importFn: newImportFn, storyIndex: newStoryIndex });
        await waitForEvents([STORY_MISSING]);

        expect(preview.view.showErrorDisplay).toHaveBeenCalled();
        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_MISSING, 'component-one--a');
      });

      it('does not re-render the story', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        mockChannel.emit.mockClear();
        projectAnnotations.renderToCanvas.mockClear();
        preview.onStoriesChanged({ importFn: newImportFn, storyIndex: newStoryIndex });
        await waitForQuiescence();

        expect(projectAnnotations.renderToCanvas).not.toHaveBeenCalled();
        expect(mockChannel.emit).not.toHaveBeenCalledWith(STORY_RENDERED, 'component-one--a');
      });

      it('re-renders the story if it is readded', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        mockChannel.emit.mockClear();
        preview.onStoriesChanged({ importFn: newImportFn, storyIndex: newStoryIndex });
        await waitForEvents([STORY_MISSING]);

        mockChannel.emit.mockClear();
        preview.onStoriesChanged({ importFn, storyIndex });
        await waitForRender();
        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_RENDERED, 'component-one--a');
      });
    });

    describe('when a mdx docs file changes', () => {
      const newUnattachedDocsExports = { default: vi.fn() };

      const newImportFn = vi.fn(async (path: string) => {
        return path === './src/Introduction.mdx' ? newUnattachedDocsExports : importFn(path);
      });

      it('emits DOCS_PREPARED', async () => {
        location.search = '?id=introduction--docs';
        const preview = await createAndRenderPreview();

        mockChannel.emit.mockClear();
        docsRenderer.render.mockClear();

        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForRender();

        expect(mockChannel.emit).toHaveBeenCalledWith(DOCS_PREPARED, {
          id: 'introduction--docs',
          parameters: expect.objectContaining({
            docs: expect.any(Object),
          }),
        });
      });

      it('renders with the generated docs parameters', async () => {
        location.search = '?id=introduction--docs&viewMode=docs';
        const preview = await createAndRenderPreview();
        mockChannel.emit.mockClear();
        docsRenderer.render.mockClear();

        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForRender();

        expect(docsRenderer.render).toHaveBeenCalledWith(
          expect.any(Object),
          expect.objectContaining({
            page: newUnattachedDocsExports.default,
            renderer: projectAnnotations.parameters.docs.renderer,
          }),
          'docs-element'
        );
      });

      it('emits DOCS_RENDERED', async () => {
        location.search = '?id=introduction--docs&viewMode=docs';
        const preview = await createAndRenderPreview();
        mockChannel.emit.mockClear();

        preview.onStoriesChanged({ importFn: newImportFn });
        await waitForRender();

        expect(mockChannel.emit).toHaveBeenCalledWith(DOCS_RENDERED, 'introduction--docs');
      });
    });
  });

  describe('onGetProjectAnnotationsChanged', () => {
    describe('if initial getProjectAnnotations threw', () => {
      it('recovers and renders the story', async () => {
        location.search = '?id=component-one--a';

        const err = new Error('meta error');
        const preview = new PreviewWeb(importFn, () => {
          throw err;
        });
        await expect(preview.ready()).rejects.toThrow(err);

        preview.onGetProjectAnnotationsChanged({ getProjectAnnotations });
        await waitForRender();

        expect(mockChannel.emit).toHaveBeenCalledWith(STORY_RENDERED, 'component-one--a');
      });

      it('sets globals from the URL', async () => {
        location.search = '?id=*&globals=a:c';

        const err = new Error('meta error');
        const preview = new PreviewWeb(importFn, () => {
          throw err;
        });
        await expect(preview.ready()).rejects.toThrow(err);

        preview.onGetProjectAnnotationsChanged({ getProjectAnnotations });
        await waitForRender();

        // @ts-expect-error Ignore protected property
        expect((preview.storyStoreValue as StoryStore<Renderer>)!.userGlobals.get()).toEqual(
          expect.objectContaining({
            a: 'c',
          })
        );
      });
    });

    describe('with no selection', () => {
      it('does not error', async () => {
        const preview = await createAndRenderPreview();
        await preview.onGetProjectAnnotationsChanged({
          getProjectAnnotations: newGetProjectAnnotations,
        });
      });
    });

    it('shows an error the new value throws', async () => {
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();

      mockChannel.emit.mockClear();
      const err = new Error('error getting meta');
      await expect(
        preview.onGetProjectAnnotationsChanged({
          getProjectAnnotations: () => {
            throw err;
          },
        })
      ).rejects.toThrow(err);

      expect(preview.view.showErrorDisplay).toHaveBeenCalled();
      expect(mockChannel.emit).toHaveBeenCalledWith(CONFIG_ERROR, err);
    });

    const newGlobalDecorator = vi.fn((s: any) => s());
    const newGetProjectAnnotations = () => {
      return {
        ...projectAnnotations,
        args: { global: 'added' },
        initialGlobals: { a: 'edited' },
        decorators: [newGlobalDecorator],
      };
    };

    it('updates globals to their new values', async () => {
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();

      mockChannel.emit.mockClear();
      preview.onGetProjectAnnotationsChanged({ getProjectAnnotations: newGetProjectAnnotations });
      await waitForRender();

      // @ts-expect-error Ignore protected property
      expect((preview.storyStoreValue as StoryStore<Renderer>)!.userGlobals.get()).toEqual(
        expect.objectContaining({
          a: 'edited',
        })
      );
    });

    it('emits SET_GLOBALS with new values', async () => {
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();

      mockChannel.emit.mockClear();
      preview.onGetProjectAnnotationsChanged({ getProjectAnnotations: newGetProjectAnnotations });
      await waitForRender();

      await waitForEvents([SET_GLOBALS]);
      expect(mockChannel.emit).toHaveBeenCalledWith(SET_GLOBALS, {
        globals: expect.objectContaining({ a: 'edited' }),
        globalTypes: {},
      });
    });

    it('updates args to their new values', async () => {
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();

      mockChannel.emit.mockClear();
      preview.onGetProjectAnnotationsChanged({ getProjectAnnotations: newGetProjectAnnotations });
      await waitForRender();

      expect(
        // @ts-expect-error Ignore protected property
        (preview.storyStoreValue as StoryStore<Renderer>)?.args.get('component-one--a')
      ).toEqual({
        foo: 'a',
        one: 1,
        global: 'added',
      });
    });

    it('emits SET_PREPARED with new args', async () => {
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();

      mockChannel.emit.mockClear();
      preview.onGetProjectAnnotationsChanged({ getProjectAnnotations: newGetProjectAnnotations });
      await waitForRender();

      expect(mockChannel.emit).toHaveBeenCalledWith(
        STORY_PREPARED,
        expect.objectContaining({
          id: 'component-one--a',
          args: { foo: 'a', one: 1, global: 'added' },
        })
      );
    });

    // Same-story re-render: the DOM is kept mounted until the new render replaces it, so the
    // scroll position survives editing preview annotations (#22057).
    it('does NOT call renderToCanvas teardown', async () => {
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();

      projectAnnotations.renderToCanvas.mockClear();
      mockChannel.emit.mockClear();
      preview.onGetProjectAnnotationsChanged({ getProjectAnnotations: newGetProjectAnnotations });
      await waitForRender();

      expect(teardownrenderToCanvas).not.toHaveBeenCalled();
    });

    it('rerenders the current story with new global meta-generated context', async () => {
      location.search = '?id=component-one--a';
      const preview = await createAndRenderPreview();

      projectAnnotations.renderToCanvas.mockClear();
      mockChannel.emit.mockClear();
      preview.onGetProjectAnnotationsChanged({ getProjectAnnotations: newGetProjectAnnotations });
      await waitForRender();

      expect(projectAnnotations.renderToCanvas).toHaveBeenCalledWith(
        expect.objectContaining({
          storyContext: expect.objectContaining({
            args: { foo: 'a', one: 'mapped-1', global: 'added' },
            globals: expect.objectContaining({ a: 'edited' }),
          }),
        }),
        'story-element'
      );
    });

    const annotationsWith = (a: string) => ({ ...projectAnnotations, initialGlobals: { a } });

    describe('while an earlier change is still loading', () => {
      it('renders the later change when the earlier one rejects after it started', async () => {
        location.search = '?id=component-one--a';
        const preview = await createAndRenderPreview();

        let rejectEarlier!: (err: Error) => void;
        const earlier = preview.onGetProjectAnnotationsChanged({
          getProjectAnnotations: () => new Promise((_, reject) => (rejectEarlier = reject)),
        });
        const later = preview.onGetProjectAnnotationsChanged({
          getProjectAnnotations: async () => annotationsWith('later'),
        });
        await new Promise((resolve) => setTimeout(resolve, 0));
        const err = new Error('error getting meta');
        rejectEarlier(err);
        await expect(earlier).rejects.toThrow(err);
        await later;

        expect(preview.previewEntryError).toBeUndefined();
        await vi.waitFor(() => {
          const events = mockChannel.emit.mock.calls.map(([event]) => event);
          expect(events.lastIndexOf(STORY_RENDERED)).toBeGreaterThan(
            events.lastIndexOf(CONFIG_ERROR)
          );
        });
      });

      it('runs each beforeAll after the cleanup of the change before it', async () => {
        location.search = '?id=component-one--a';
        const calls: string[] = [];
        const preview = await createAndRenderPreview({
          getProjectAnnotations: () => ({
            ...projectAnnotations,
            beforeAll: () => () => void calls.push('initial cleanup'),
          }),
        });

        const [earlierBeforeAll, finishEarlierBeforeAll] = createGate();
        const earlier = preview.onGetProjectAnnotationsChanged({
          getProjectAnnotations: () => ({
            ...annotationsWith('earlier'),
            beforeAll: async () => {
              calls.push('earlier beforeAll');
              await earlierBeforeAll;
              return () => void calls.push('earlier cleanup');
            },
          }),
        });
        const later = preview.onGetProjectAnnotationsChanged({
          getProjectAnnotations: () => ({
            ...annotationsWith('later'),
            beforeAll: () => void calls.push('later beforeAll'),
          }),
        });
        await new Promise((resolve) => setTimeout(resolve, 0));
        finishEarlierBeforeAll();
        await Promise.all([earlier, later]);

        expect(calls).toEqual([
          'initial cleanup',
          'earlier beforeAll',
          'earlier cleanup',
          'later beforeAll',
        ]);
        // @ts-expect-error Ignore protected property
        expect((preview.storyStoreValue as StoryStore<Renderer>)!.userGlobals.get()).toEqual(
          expect.objectContaining({ a: 'later' })
        );
      });
    });

    describe('while the preview is still initializing', () => {
      it('finishes initializing before it applies a change that arrived while the story index loaded', async () => {
        location.search = '?id=component-one--a';
        const [index, resolveIndex] = createGate();
        mockFetchResult = { status: 200, json: () => index };
        const preview = new PreviewWeb(importFn, getProjectAnnotations);

        const later = preview.onGetProjectAnnotationsChanged({
          getProjectAnnotations: () => annotationsWith('later'),
        });
        await new Promise((resolve) => setTimeout(resolve, 0));
        resolveIndex(storyIndex);
        await later;

        const emitted = mockChannel.emit.mock.calls;
        const initialized = emitted.findIndex(([event]) => event === PREVIEW_INITIALIZED);
        const laterGlobals = emitted.findIndex(
          ([event, payload]) => event === SET_GLOBALS && payload.globals.a === 'later'
        );
        expect(initialized).toBeGreaterThan(-1);
        expect(laterGlobals).toBeGreaterThan(initialized);
        // @ts-expect-error Ignore protected property
        expect((preview.storyStoreValue as StoryStore<Renderer>)!.userGlobals.get()).toEqual(
          expect.objectContaining({ a: 'later' })
        );
      });
    });
  });

  describe('onNavigateUrl', () => {
    it('scrolls the view to the anchor when NAVIGATE_URL is emitted on the channel', async () => {
      document.location.search = '?id=component-one--docs&viewMode=docs';
      const preview = await createAndRenderPreview();

      emitter.emit(NAVIGATE_URL, '#a-heading');

      expect(preview.view.scrollToAnchor).toHaveBeenCalledWith('#a-heading');
    });

    it('does not scroll for a url that is not an in-page anchor', async () => {
      document.location.search = '?id=component-one--docs&viewMode=docs';
      const preview = await createAndRenderPreview();

      emitter.emit(NAVIGATE_URL, '/?path=/story/component-one--a');

      expect(preview.view.scrollToAnchor).not.toHaveBeenCalled();
    });

    it('does not throw when the view does not implement scrollToAnchor', async () => {
      document.location.search = '?id=component-one--docs&viewMode=docs';
      const preview = await createAndRenderPreview();
      preview.view.scrollToAnchor = undefined;

      expect(() => preview.onNavigateUrl('#a-heading')).not.toThrow();
    });
  });

  describe('onKeydown', () => {
    it('forwards F6 from inputs and keeps the browser from acting on it, so landmarks can be navigated from anywhere in the story', async () => {
      vi.stubGlobal('parent', {});
      location.search = '?id=component-one--docs&viewMode=docs';
      const preview = await createAndRenderPreview();

      const event = {
        key: 'F6',
        shiftKey: true,
        preventDefault: vi.fn(),
        target: { tagName: 'input', getAttribute: vi.fn().mockReturnValue(null) },
      };
      preview.onKeydown(event as any);

      expect(event.preventDefault).toHaveBeenCalled();
      expect(mockChannel.emit).toHaveBeenCalledWith(PREVIEW_KEYDOWN, {
        event: expect.objectContaining({ key: 'F6', shiftKey: true }),
      });
    });

    it('keeps a story from wrapping around its own React Aria landmarks, so F6 moves on to the manager', async () => {
      vi.stubGlobal('parent', {});
      location.search = '?id=component-one--docs&viewMode=docs';
      await createAndRenderPreview();

      const wrap = new CustomEvent('react-aria-landmark-navigation', {
        detail: { direction: 'forward' },
        bubbles: true,
        cancelable: true,
      });
      globalThis.dispatchEvent(wrap);

      expect(wrap.defaultPrevented).toBe(true);
    });

    it('lets a story wrap around its own React Aria landmarks when it is the top-level document', async () => {
      vi.stubGlobal('parent', globalThis.self);
      location.search = '?id=component-one--docs&viewMode=docs';
      await createAndRenderPreview();

      const wrap = new CustomEvent('react-aria-landmark-navigation', {
        detail: { direction: 'forward' },
        bubbles: true,
        cancelable: true,
      });
      globalThis.dispatchEvent(wrap);

      expect(wrap.defaultPrevented).toBe(false);
    });

    it('sets up its listeners when the global has no addEventListener, as in React Native', async () => {
      vi.stubGlobal('addEventListener', undefined);
      location.search = '?id=component-one--docs&viewMode=docs';

      await expect(createAndRenderPreview()).resolves.toBeDefined();
    });

    it('leaves F6 to the browser when the preview is the top-level document', async () => {
      vi.stubGlobal('parent', globalThis.self);
      location.search = '?id=component-one--docs&viewMode=docs';
      const preview = await createAndRenderPreview();

      const event = {
        key: 'F6',
        preventDefault: vi.fn(),
        target: { tagName: 'input', getAttribute: vi.fn().mockReturnValue(null) },
      };
      preview.onKeydown(event as any);

      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(mockChannel.emit).not.toHaveBeenCalledWith(
        PREVIEW_KEYDOWN,
        expect.objectContaining({})
      );
    });

    it('emits PREVIEW_KEYDOWN for regular elements', async () => {
      location.search = '?id=component-one--docs&viewMode=docs';
      const preview = await createAndRenderPreview();

      preview.onKeydown({
        composedPath: vi
          .fn()
          .mockReturnValue([{ tagName: 'div', getAttribute: vi.fn().mockReturnValue(null) }]),
      } as any);

      expect(mockChannel.emit).toHaveBeenCalledWith(PREVIEW_KEYDOWN, expect.objectContaining({}));
    });

    it('emits PREVIEW_KEYDOWN for regular elements, fallback to event.target', async () => {
      location.search = '?id=component-one--docs&viewMode=docs';
      const preview = await createAndRenderPreview();

      preview.onKeydown({
        target: { tagName: 'div', getAttribute: vi.fn().mockReturnValue(null) },
      } as any);

      expect(mockChannel.emit).toHaveBeenCalledWith(PREVIEW_KEYDOWN, expect.objectContaining({}));
    });

    it('does not emit PREVIEW_KEYDOWN for input elements', async () => {
      location.search = '?id=component-one--docs&viewMode=docs';
      const preview = await createAndRenderPreview();

      preview.onKeydown({
        composedPath: vi
          .fn()
          .mockReturnValue([{ tagName: 'input', getAttribute: vi.fn().mockReturnValue(null) }]),
      } as any);

      expect(mockChannel.emit).not.toHaveBeenCalledWith(
        PREVIEW_KEYDOWN,
        expect.objectContaining({})
      );
    });

    it('does not emit PREVIEW_KEYDOWN for select elements', async () => {
      location.search = '?id=component-one--docs&viewMode=docs';
      const preview = await createAndRenderPreview();

      preview.onKeydown({
        composedPath: vi
          .fn()
          .mockReturnValue([{ tagName: 'select', getAttribute: vi.fn().mockReturnValue(null) }]),
      } as any);

      expect(mockChannel.emit).not.toHaveBeenCalledWith(
        PREVIEW_KEYDOWN,
        expect.objectContaining({})
      );
    });

    it('does not emit PREVIEW_KEYDOWN for an Escape whose default the story prevented', async () => {
      location.search = '?id=component-one--docs&viewMode=docs';
      const preview = await createAndRenderPreview();

      preview.onKeydown({
        key: 'Escape',
        defaultPrevented: true,
        composedPath: vi
          .fn()
          .mockReturnValue([{ tagName: 'div', getAttribute: vi.fn().mockReturnValue(null) }]),
      } as any);

      expect(mockChannel.emit).not.toHaveBeenCalledWith(
        PREVIEW_KEYDOWN,
        expect.objectContaining({})
      );
    });

    it('does not emit PREVIEW_KEYDOWN for an Escape pressed in a modal dialog', async () => {
      location.search = '?id=component-one--docs&viewMode=docs';
      const preview = await createAndRenderPreview();

      preview.onKeydown({
        key: 'Escape',
        composedPath: vi.fn().mockReturnValue([
          { tagName: 'BUTTON', getAttribute: vi.fn().mockReturnValue(null) },
          { tagName: 'DIALOG', matches: (selector: string) => selector === ':modal' },
        ]),
      } as any);

      expect(mockChannel.emit).not.toHaveBeenCalledWith(
        PREVIEW_KEYDOWN,
        expect.objectContaining({})
      );
    });

    it('emits PREVIEW_KEYDOWN for a key other than Escape whose default the story prevented', async () => {
      location.search = '?id=component-one--docs&viewMode=docs';
      const preview = await createAndRenderPreview();

      preview.onKeydown({
        key: 'ArrowDown',
        defaultPrevented: true,
        composedPath: vi
          .fn()
          .mockReturnValue([{ tagName: 'div', getAttribute: vi.fn().mockReturnValue(null) }]),
      } as any);

      expect(mockChannel.emit).toHaveBeenCalledWith(PREVIEW_KEYDOWN, {
        event: expect.objectContaining({ key: 'ArrowDown' }),
      });
    });

    it('emits PREVIEW_KEYDOWN for an Escape pressed in a non-modal dialog', async () => {
      location.search = '?id=component-one--docs&viewMode=docs';
      const preview = await createAndRenderPreview();

      preview.onKeydown({
        key: 'Escape',
        composedPath: vi.fn().mockReturnValue([
          { tagName: 'BUTTON', getAttribute: vi.fn().mockReturnValue(null) },
          { tagName: 'DIALOG', matches: () => false },
        ]),
      } as any);

      expect(mockChannel.emit).toHaveBeenCalledWith(PREVIEW_KEYDOWN, {
        event: expect.objectContaining({ key: 'Escape' }),
      });
    });

    it('does not emit PREVIEW_KEYDOWN during story play functions', async () => {
      location.search = '?id=component-one--a';

      const [gate, openGate] = createGate();
      componentOneExports.a.play.mockImplementationOnce(async () => gate);
      const preview = new PreviewWeb(importFn, getProjectAnnotations);
      await preview.ready();
      await waitForRenderPhase('playing');

      await preview.onKeydown({
        target: { tagName: 'div', getAttribute: vi.fn().mockReturnValue(null) },
      } as any);

      expect(mockChannel.emit).not.toHaveBeenCalledWith(
        PREVIEW_KEYDOWN,
        expect.objectContaining({})
      );
      openGate();
    });

    it('does not emit PREVIEW_KEYDOWN during docs play functions', async () => {
      location.search = '?id=component-one--a';

      const preview = await createAndRenderPreview();

      mockChannel.emit.mockClear();
      const [gate, openGate] = createGate();
      componentOneExports.b.play.mockImplementationOnce(async () => gate);
      // @ts-expect-error (not strict)
      preview.renderStoryToElement(
        // @ts-expect-error Ignore protected property
        await (preview.storyStoreValue as StoryStore<Renderer>)?.loadStory({
          storyId: 'component-one--b',
        }),
        {} as any,
        {} as any
      );
      await waitForRenderPhase('playing');

      await preview.onKeydown({
        target: { tagName: 'div', getAttribute: vi.fn().mockReturnValue(null) },
      } as any);

      expect(mockChannel.emit).not.toHaveBeenCalledWith(
        PREVIEW_KEYDOWN,
        expect.objectContaining({})
      );
      openGate();
    });
  });

  describe('extract', () => {
    it('throws an error if preview.js throws', async () => {
      const err = new Error('meta error');
      const preview = new PreviewWeb(importFn, () => {
        throw err;
      });
      await expect(preview.ready()).rejects.toThrow(/meta error/);
      await expect(preview.extract()).rejects.toThrow();
    });

    it('shows an error if the stories.json endpoint 500s', async () => {
      const err = new Error('sort error');
      mockFetchResult = { status: 500, text: async () => err.toString() };

      const preview = new PreviewWeb(importFn, getProjectAnnotations);
      await expect(preview.ready()).rejects.toThrow('sort error');

      await expect(preview.extract()).rejects.toThrow();
    });

    it('waits for stories to be cached', async () => {
      const [gate, openGate] = createGate();

      const gatedImportFn = async (path: string) => {
        await gate;
        return importFn(path);
      };

      const preview = await createAndRenderPreview({ importFn: gatedImportFn });

      let extracted = false;
      preview.extract().then(() => {
        extracted = true;
      });

      expect(extracted).toBe(false);

      openGate();
      await new Promise((r) => setTimeout(r, 0)); // Let the promise resolve
      expect(extracted).toBe(true);

      expect(await preview.extract()).toMatchInlineSnapshot(`
        {
          "component-one--a": {
            "argTypes": {
              "foo": {
                "name": "foo",
                "type": {
                  "name": "string",
                },
              },
              "one": {
                "mapping": {
                  "1": "mapped-1",
                },
                "name": "one",
                "type": {
                  "name": "string",
                },
              },
            },
            "args": {
              "foo": "a",
              "one": 1,
            },
            "component": undefined,
            "componentId": "component-one",
            "globals": {
              "a": "b",
              "backgrounds": {
                "grid": false,
                "value": undefined,
              },
              "measureEnabled": false,
              "outline": false,
              "viewport": {
                "isRotated": false,
                "value": undefined,
              },
            },
            "id": "component-one--a",
            "initialArgs": {
              "foo": "a",
              "one": 1,
            },
            "kind": "Component One",
            "name": "A",
            "parameters": {
              "__isArgsStory": false,
              "backgrounds": {
                "disable": false,
                "grid": {
                  "cellAmount": 5,
                  "cellSize": 20,
                  "opacity": 0.5,
                },
              },
              "docs": {
                "container": [MockFunction],
                "page": [MockFunction],
                "renderer": [Function],
              },
              "fileName": "./src/ComponentOne.stories.js",
              "throwPlayFunctionExceptions": false,
            },
            "story": "A",
            "storyGlobals": {},
            "storyId": "component-one--a",
            "subcomponents": undefined,
            "tags": [
              "dev",
              "test",
            ],
            "testingLibraryRender": undefined,
            "title": "Component One",
            "usesMount": false,
          },
          "component-one--b": {
            "argTypes": {
              "foo": {
                "name": "foo",
                "type": {
                  "name": "string",
                },
              },
              "one": {
                "mapping": {
                  "1": "mapped-1",
                },
                "name": "one",
                "type": {
                  "name": "string",
                },
              },
            },
            "args": {
              "foo": "b",
              "one": 1,
            },
            "component": undefined,
            "componentId": "component-one",
            "globals": {
              "a": "b",
              "backgrounds": {
                "grid": false,
                "value": undefined,
              },
              "measureEnabled": false,
              "outline": false,
              "viewport": {
                "isRotated": false,
                "value": undefined,
              },
            },
            "id": "component-one--b",
            "initialArgs": {
              "foo": "b",
              "one": 1,
            },
            "kind": "Component One",
            "name": "B",
            "parameters": {
              "__isArgsStory": false,
              "backgrounds": {
                "disable": false,
                "grid": {
                  "cellAmount": 5,
                  "cellSize": 20,
                  "opacity": 0.5,
                },
              },
              "docs": {
                "container": [MockFunction],
                "page": [MockFunction],
                "renderer": [Function],
              },
              "fileName": "./src/ComponentOne.stories.js",
              "throwPlayFunctionExceptions": false,
            },
            "story": "B",
            "storyGlobals": {},
            "storyId": "component-one--b",
            "subcomponents": undefined,
            "tags": [
              "dev",
              "test",
            ],
            "testingLibraryRender": undefined,
            "title": "Component One",
            "usesMount": false,
          },
          "component-one--e": {
            "argTypes": {},
            "args": {},
            "component": undefined,
            "componentId": "component-one",
            "globals": {
              "a": "b",
              "backgrounds": {
                "grid": false,
                "value": undefined,
              },
              "measureEnabled": false,
              "outline": false,
              "viewport": {
                "isRotated": false,
                "value": undefined,
              },
            },
            "id": "component-one--e",
            "initialArgs": {},
            "kind": "Component One",
            "name": "E",
            "parameters": {
              "__isArgsStory": false,
              "backgrounds": {
                "disable": false,
                "grid": {
                  "cellAmount": 5,
                  "cellSize": 20,
                  "opacity": 0.5,
                },
              },
              "docs": {
                "page": [MockFunction],
                "renderer": [Function],
              },
              "fileName": "./src/ExtraComponentOne.stories.js",
              "throwPlayFunctionExceptions": false,
            },
            "playFunction": undefined,
            "story": "E",
            "storyGlobals": {},
            "storyId": "component-one--e",
            "subcomponents": undefined,
            "tags": [
              "dev",
              "test",
            ],
            "testingLibraryRender": undefined,
            "title": "Component One",
            "usesMount": false,
          },
          "component-two--c": {
            "argTypes": {
              "foo": {
                "name": "foo",
                "type": {
                  "name": "string",
                },
              },
            },
            "args": {
              "foo": "c",
            },
            "component": undefined,
            "componentId": "component-two",
            "globals": {
              "a": "b",
              "backgrounds": {
                "grid": false,
                "value": undefined,
              },
              "measureEnabled": false,
              "outline": false,
              "viewport": {
                "isRotated": false,
                "value": undefined,
              },
            },
            "id": "component-two--c",
            "initialArgs": {
              "foo": "c",
            },
            "kind": "Component Two",
            "name": "C",
            "parameters": {
              "__isArgsStory": false,
              "backgrounds": {
                "disable": false,
                "grid": {
                  "cellAmount": 5,
                  "cellSize": 20,
                  "opacity": 0.5,
                },
              },
              "docs": {
                "renderer": [Function],
              },
              "fileName": "./src/ComponentTwo.stories.js",
              "throwPlayFunctionExceptions": false,
            },
            "playFunction": undefined,
            "story": "C",
            "storyGlobals": {},
            "storyId": "component-two--c",
            "subcomponents": undefined,
            "tags": [
              "dev",
              "test",
            ],
            "testingLibraryRender": undefined,
            "title": "Component Two",
            "usesMount": false,
          },
        }
      `);
    });
  });
});

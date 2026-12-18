// @vitest-environment node
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import type { ProjectAnnotations } from 'storybook/internal/csf';
import { ArgTypesRemovedFromStoryContextError } from 'storybook/internal/preview-errors';
import type {
  ComponentAnnotations as Meta,
  Store_CSFExports,
  StoryAnnotationsOrFn as Story,
} from 'storybook/internal/types';

import { getCoreAnnotations } from '../../../../csf/core-annotations.ts';
import { definePreview } from '../../../../csf/csf-factories.ts';
import { Tag } from '../../../../shared/constants/tags.ts';
import * as defaultExportAnnotations from './__mocks__/defaultExportAnnotations.mockfile.ts';
import * as namedExportAnnotations from './__mocks__/namedExportAnnotations.mockfile.ts';
import {
  cleanupStories,
  composeStories,
  composeStory,
  setProjectAnnotations,
} from './portable-stories.ts';

type StoriesModule = Store_CSFExports & Record<string, any>;

// Most integration tests for this functionality are located under renderers/react
describe('composeStory', () => {
  const meta: Meta = {
    title: 'Button',
    parameters: {
      firstAddon: true,
    },
    args: {
      label: 'Hello World',
      primary: true,
    },
    tags: ['metaTag'],
  };

  it('should return composed beforeAll as part of project annotations', async () => {
    const after = vi.fn();
    const before = vi.fn((n) => () => after(n));
    const finalAnnotations = setProjectAnnotations([
      { beforeAll: () => before(1) },
      { beforeAll: () => before(2) },
      { beforeAll: () => before(3) },
    ]);

    const cleanup = await finalAnnotations.beforeAll?.();
    expect(before.mock.calls).toEqual([[1], [2], [3]]);

    await cleanup?.();
    expect(after.mock.calls).toEqual([[3], [2], [1]]);
  });

  it('should return composed project annotations via setProjectAnnotations', () => {
    const firstAnnotations = {
      parameters: { foo: 'bar' },
      tags: [Tag.AUTODOCS],
    };

    const secondAnnotations = {
      args: {
        foo: 'bar',
      },
    };
    const finalAnnotations = setProjectAnnotations([firstAnnotations, secondAnnotations]);
    expect(finalAnnotations).toEqual(
      expect.objectContaining({
        parameters: expect.objectContaining({ foo: 'bar' }),
        args: { foo: 'bar' },
        tags: [Tag.AUTODOCS],
      })
    );
  });

  it('injects the core annotations once for plain (CSF3) project annotations', () => {
    const coreLoaderCount = getCoreAnnotations().flatMap((it) => (it as any).loaders ?? []).length;
    const finalAnnotations = setProjectAnnotations([{ render: () => {} }]);

    expect(coreLoaderCount).toBeGreaterThan(0);
    expect(finalAnnotations.loaders).toHaveLength(coreLoaderCount);
  });

  it('does NOT double the core annotations for a CSF4 composed preview (addon-vitest path)', () => {
    // addon-vitest's setup file calls setProjectAnnotations(getProjectAnnotations()), where the
    // CSF4 codegen returns the already-core-composed `definePreview().composed`.
    const composed = definePreview({ renderToCanvas: () => {} }).composed;
    const coreLoaderCount = getCoreAnnotations().flatMap((it) => (it as any).loaders ?? []).length;

    const finalAnnotations = setProjectAnnotations(composed);

    expect(finalAnnotations.loaders).toHaveLength(coreLoaderCount);
  });

  it('should compose project annotations in all module formats', () => {
    setProjectAnnotations([defaultExportAnnotations, namedExportAnnotations]);

    const Story: Story = {
      render: () => {},
    };

    const composedStory = composeStory(Story, meta);
    expect(composedStory.parameters.fromAnnotations.asObjectImport).toEqual(true);
    expect(composedStory.parameters.fromAnnotations.asDefaultImport).toEqual(true);
  });

  it('should compose project annotations when used in named and default exports from the same module', () => {
    setProjectAnnotations([
      {
        initialGlobals: { namedExportAnnotation: true },
        default: {
          parameters: { defaultExportAnnotation: true },
        },
      },
    ]);

    const Story: Story = {
      render: () => {},
    };

    const composedStory = composeStory(Story, meta);
    expect(composedStory.parameters.defaultExportAnnotation).toEqual(true);
    expect(composedStory.globals.namedExportAnnotation).toEqual(true);
  });

  it('should return story with composed annotations from story, meta and project', () => {
    const decoratorFromProjectAnnotations = vi.fn((StoryFn) => StoryFn());
    const decoratorFromStoryAnnotations = vi.fn((StoryFn) => StoryFn());
    const projectAnnotations = {
      parameters: { injected: true },
      globalTypes: {
        locale: {},
      },
      decorators: [decoratorFromProjectAnnotations],
      tags: ['projectTag'],
    };

    setProjectAnnotations(projectAnnotations);

    const Story: Story = {
      render: () => {},
      args: { primary: true },
      parameters: {
        secondAddon: true,
      },
      decorators: [decoratorFromStoryAnnotations],
      tags: ['storyTag'],
    };

    const composedStory = composeStory(Story, meta);
    expect(composedStory.args).toEqual({ ...Story.args, ...meta.args });
    expect(composedStory.parameters).toEqual(
      expect.objectContaining({ ...Story.parameters, ...meta.parameters })
    );
    expect(composedStory.tags).toEqual([Tag.DEV, Tag.TEST, 'projectTag', 'metaTag', 'storyTag']);

    composedStory();

    expect(decoratorFromProjectAnnotations).toHaveBeenCalledOnce();
    expect(decoratorFromStoryAnnotations).toHaveBeenCalledOnce();
  });

  it('should map args and leave out conditional args when the story is called', () => {
    const Story: Story = {
      render: (args) => args,
      args: { label: 'Bold', advanced: false, extra: 'advanced only' },
      argTypes: {
        label: { options: ['Normal', 'Bold'], mapping: { Bold: 'mapped bold' } },
        extra: { if: { arg: 'advanced' } },
      },
    };

    const composedStory = composeStory(Story, meta);

    expect(composedStory()).toEqual({ label: 'mapped bold', primary: true, advanced: false });
    expect(composedStory({ advanced: true })).toEqual({
      label: 'mapped bold',
      primary: true,
      advanced: true,
      extra: 'advanced only',
    });
  });

  it('should compose with a play function', async () => {
    const spy = vi.fn();
    const Story: Story = () => {};
    Story.args = {
      primary: true,
    };
    Story.play = async (context: any) => {
      spy(context);
    };

    const composedStory = composeStory(Story, meta, {
      mount: (context) => async () => {
        return context.canvas;
      },
    });
    await composedStory.play?.({ canvasElement: null });
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        args: {
          ...Story.args,
          ...meta.args,
        },
      })
    );
  });

  it('hides argTypes from the play function and the render function', async () => {
    const hookContexts: any[] = [];
    const renderContexts: any[] = [];
    const Story: Story = {
      argTypes: { label: { name: 'label' } },
      render: (_args, context) => {
        renderContexts.push(context);
      },
      play: async (context) => {
        hookContexts.push(context);
      },
    };

    const composedStory = composeStory(Story, meta, {
      mount: (context) => async () => {
        context.renderToCanvas();
        return context.canvas;
      },
      renderToCanvas: ({ storyFn }) => {
        storyFn();
      },
    });
    await composedStory.run({ canvasElement: {} });

    expect(hookContexts).toHaveLength(1);
    expect(() => hookContexts[0].argTypes).toThrow(ArgTypesRemovedFromStoryContextError);
    expect(renderContexts).toHaveLength(1);
    expect(() => renderContexts[0].argTypes).toThrow(ArgTypesRemovedFromStoryContextError);
  });

  it('should merge parameters with correct precedence in all combinations', async () => {
    const storyAnnotations = { render: () => {} };
    const metaAnnotations: Meta = { parameters: { label: 'meta' } };
    const projectAnnotations: Meta = { parameters: { label: 'projectOverrides' } };

    const storyPrecedence = composeStory(
      { ...storyAnnotations, parameters: { label: 'story' } },
      metaAnnotations,
      projectAnnotations
    );
    expect(storyPrecedence.parameters.label).toEqual('story');

    const metaPrecedence = composeStory(storyAnnotations, metaAnnotations, projectAnnotations);
    expect(metaPrecedence.parameters.label).toEqual('meta');

    const projectPrecedence = composeStory(storyAnnotations, {}, projectAnnotations);
    expect(projectPrecedence.parameters.label).toEqual('projectOverrides');

    setProjectAnnotations({ parameters: { label: 'setProjectAnnotationsOverrides' } });
    const setProjectAnnotationsPrecedence = composeStory(storyAnnotations, {}, {});
    expect(setProjectAnnotationsPrecedence.parameters.label).toEqual(
      'setProjectAnnotationsOverrides'
    );
  });

  it('should merge globals with correct precedence in all combinations', async () => {
    const renderSpy = vi.fn();
    const storyAnnotations = { render: renderSpy };
    const metaAnnotations: Meta = { globals: { language: 'de' } };
    const projectAnnotations: ProjectAnnotations = { initialGlobals: { language: 'nl' } };

    const storyPrecedence = composeStory(
      { ...storyAnnotations, globals: { language: 'pt' } },
      metaAnnotations,
      projectAnnotations
    );
    storyPrecedence();
    expect(renderSpy.mock.calls[0][1]).toEqual(
      expect.objectContaining({ globals: expect.objectContaining({ language: 'pt' }) })
    );

    renderSpy.mockClear();

    const metaPrecedence = composeStory(storyAnnotations, metaAnnotations, projectAnnotations);
    metaPrecedence();
    expect(renderSpy.mock.calls[0][1]).toEqual(
      expect.objectContaining({ globals: expect.objectContaining({ language: 'de' }) })
    );

    renderSpy.mockClear();

    const projectPrecedence = composeStory(storyAnnotations, {}, projectAnnotations);
    projectPrecedence();
    expect(renderSpy.mock.calls[0][1]).toEqual(
      expect.objectContaining({ globals: expect.objectContaining({ language: 'nl' }) })
    );

    renderSpy.mockClear();

    setProjectAnnotations({ initialGlobals: { language: 'be' } });
    const setProjectAnnotationsPrecedence = composeStory(storyAnnotations, {}, {});
    setProjectAnnotationsPrecedence();
    expect(renderSpy.mock.calls[0][1]).toEqual(
      expect.objectContaining({ globals: expect.objectContaining({ language: 'be' }) })
    );
  });

  it('should seed globals from initialGlobals only; globalTypes declarations do not seed', async () => {
    const storyAnnotations = { render: () => {} };
    const metaAnnotations: Meta = {};
    const projectAnnotations: ProjectAnnotations = {
      initialGlobals: { language: 'nl' },
      globalTypes: {
        theme: {},
      },
    };

    const composed = composeStory(storyAnnotations, metaAnnotations, projectAnnotations);
    // theme is declared but never seeded; language comes from initialGlobals alone
    expect(composed.globals.theme).toBeUndefined();
    expect(composed.globals.language).toEqual('nl');
  });

  it('should call and compose loaders data', async () => {
    const loadSpy = vi.fn();
    const args = { story: 'story' };
    const LoaderStory: Story = {
      args,
      loaders: [
        async (context) => {
          loadSpy();
          expect(context.args).toEqual(args);
          return {
            foo: 'bar',
          };
        },
      ],
      render: (_args, { loaded }) => {
        expect(loaded).toEqual({ foo: 'bar' });
      },
    };

    const composedStory = composeStory(LoaderStory, {});
    await composedStory.load();
    composedStory();
    expect(loadSpy).toHaveBeenCalled();
  });

  it('should work with spies set up in loaders', async () => {
    const spyFn = vi.fn();

    const Story: Story = {
      args: {
        spyFn,
      },
      loaders: [
        async () => {
          spyFn.mockReturnValue('mockedData');
        },
      ],
      render: (args) => {
        const data = args.spyFn();
        expect(data).toBe('mockedData');
      },
    };

    const composedStory = composeStory(Story, {});
    await composedStory.load();
    composedStory();
    expect(spyFn).toHaveBeenCalled();
  });

  it('should work with spies set up in beforeEach', async () => {
    const spyFn = vi.fn();

    const Story: Story = {
      args: {
        spyFn,
      },
      beforeEach: async () => {
        spyFn.mockReturnValue('mockedData');
      },
      render: (args) => {
        const data = args.spyFn();
        expect(data).toBe('mockedData');
      },
    };

    const composedStory = composeStory(Story, {});
    await composedStory.load();
    composedStory();
    expect(spyFn).toHaveBeenCalled();
  });

  it('should call beforeEach from Project, Meta and Story level', async () => {
    const beforeEachSpy = vi.fn();
    const cleanupSpy = vi.fn();

    const metaObj: Meta = {
      beforeEach: async () => {
        beforeEachSpy('define from meta');

        return () => {
          cleanupSpy('cleanup from meta');
        };
      },
    };

    const Story: Story = {
      render: () => 'foo',
      beforeEach: async () => {
        beforeEachSpy('define from story');

        return () => {
          cleanupSpy('cleanup from story');
        };
      },
    };

    const composedStory = composeStory(Story, metaObj, {
      beforeEach: async () => {
        beforeEachSpy('define from project');

        return () => {
          cleanupSpy('cleanup from project');
        };
      },
    });
    await composedStory.load();
    composedStory();
    expect(beforeEachSpy).toHaveBeenNthCalledWith(1, 'define from project');
    expect(beforeEachSpy).toHaveBeenNthCalledWith(2, 'define from meta');
    expect(beforeEachSpy).toHaveBeenNthCalledWith(3, 'define from story');

    // simulate the next story's load to trigger cleanup
    await composedStory.load();
    expect(cleanupSpy).toHaveBeenNthCalledWith(1, 'cleanup from story');
    expect(cleanupSpy).toHaveBeenNthCalledWith(2, 'cleanup from meta');
    expect(cleanupSpy).toHaveBeenNthCalledWith(3, 'cleanup from project');
  });

  it('should call beforeEach after loaders', async () => {
    const spyFn = vi.fn();

    const Story: Story = {
      render: () => 'foo',
      loaders: async () => {
        spyFn('from loaders');
      },
      beforeEach: async () => {
        spyFn('from beforeEach');
      },
    };

    const composedStory = composeStory(Story, {});
    await composedStory.load();
    expect(spyFn).toHaveBeenNthCalledWith(1, 'from loaders');
    expect(spyFn).toHaveBeenNthCalledWith(2, 'from beforeEach');
  });

  it('should throw an error if Story is undefined', () => {
    expect(() => {
      // @ts-expect-error (invalid input)
      composeStory(undefined, meta);
    }).toThrow();
  });

  describe('Id of the story', () => {
    it('is exposed correctly when composeStories is used', () => {
      const module: StoriesModule = {
        default: {
          title: 'Example/Button',
        },
        CSF3Primary: () => {},
      };
      const Primary = composeStory(module.CSF3Primary, module.default, {});
      expect(Primary.id).toBe('example-button--csf-3-primary');
    });
    it('is exposed correctly when composeStory is used and exportsName is passed', () => {
      const module: StoriesModule = {
        default: {
          title: 'Example/Button',
        },
        CSF3Primary: () => {},
      };
      const Primary = composeStory(module.CSF3Primary, module.default, {}, {}, 'overwritten');
      expect(Primary.id).toBe('example-button--overwritten');
    });
    it("is not unique when composeStory is used and exportsName isn't passed", () => {
      const Primary = composeStory({ render: () => {} }, {});
      expect(Primary.id).toContain('composedstory--unnamed-story');
    });
  });
});

describe('composeStories', () => {
  const composeStoryFn = vi.fn((v) => v);
  const defaultAnnotations = { render: () => '' };
  it('should call composeStoryFn with stories', () => {
    const composeStorySpy = vi.fn((v) => v);
    const module: StoriesModule = {
      default: {
        title: 'Button',
      },
      StoryOne: () => {},
      StoryTwo: () => {},
    };
    const globalConfig = {};
    composeStories(module, globalConfig, composeStorySpy);
    expect(composeStorySpy).toHaveBeenCalledWith(
      module.StoryOne,
      module.default,
      globalConfig,
      'StoryOne'
    );
    expect(composeStorySpy).toHaveBeenCalledWith(
      module.StoryTwo,
      module.default,
      globalConfig,
      'StoryTwo'
    );
  });

  it('should not call composeStoryFn for non-story exports', () => {
    const composeStorySpy = vi.fn((v) => v);
    const module: StoriesModule = {
      default: {
        title: 'Button',
        excludeStories: /Data/,
      },
      mockData: {},
    };
    composeStories(module, defaultAnnotations, composeStoryFn);
    expect(composeStorySpy).not.toHaveBeenCalled();
  });

  describe('non-story exports', () => {
    it('should filter non-story exports with excludeStories', () => {
      const StoryModuleWithNonStoryExports: StoriesModule = {
        default: {
          title: 'Some/Component',
          excludeStories: /.*Data/,
        },
        LegitimateStory: () => 'hello world',
        mockData: {},
      };

      const result = composeStories(
        StoryModuleWithNonStoryExports,
        defaultAnnotations,
        composeStoryFn
      );
      expect(Object.keys(result)).not.toContain('mockData');
    });

    it('should filter non-story exports with includeStories', () => {
      const StoryModuleWithNonStoryExports: StoriesModule = {
        default: {
          title: 'Some/Component',
          includeStories: /.*Story/,
        },
        LegitimateStory: () => 'hello world',
        mockData: {},
      };

      const result = composeStories(
        StoryModuleWithNonStoryExports,
        defaultAnnotations,
        composeStoryFn
      );
      expect(Object.keys(result)).not.toContain('mockData');
    });
  });
});

describe('setProjectAnnotations', () => {
  it('throws once addon-vitest has applied the project annotations', () => {
    onTestFinished(() => {
      delete globalThis.__STORYBOOK_ADDON_VITEST_PROJECT_ANNOTATIONS_APPLIED__;
    });
    globalThis.__STORYBOOK_ADDON_VITEST_PROJECT_ANNOTATIONS_APPLIED__ = true;

    expect(() => setProjectAnnotations({})).toThrow(
      'setProjectAnnotations() was called from a Vitest setup file'
    );
  });
});

describe('cleanupStories', () => {
  it('executes cleanups in reverse order and clears the registry', async () => {
    const order: number[] = [];
    const story = composeStory(
      { render: () => {} },
      {},
      {
        renderToCanvas: () => () => {
          order.push(2);
        },
        beforeEach: () => () => {
          order.push(1);
        },
      }
    );

    await story.run({ canvasElement: {} as HTMLElement });
    expect(order).toEqual([]);

    await cleanupStories();
    expect(order).toEqual([2, 1]);

    // Repeated call is safe and does not re-run callbacks
    await cleanupStories();
    expect(order).toEqual([2, 1]);
  });

  it('executes later callbacks even when an earlier callback fails, preserves reverse order, and reports single failure', async () => {
    const executionOrder: string[] = [];
    const story = composeStory(
      { render: () => {} },
      {},
      {
        // Registered 2nd: will execute 1st in reverse order
        renderToCanvas: () => () => {
          executionOrder.push('first-to-run (failing)');
          throw new Error('first cleanup error');
        },
        // Registered 1st: will execute 2nd in reverse order
        beforeEach: () => () => {
          executionOrder.push('second-to-run (succeeding)');
        },
      }
    );

    await story.run({ canvasElement: {} as HTMLElement });

    await expect(cleanupStories()).rejects.toThrow('first cleanup error');
    expect(executionOrder).toEqual(['first-to-run (failing)', 'second-to-run (succeeding)']);

    // Repeated call is safe and does not throw or re-run
    await expect(cleanupStories()).resolves.toBeUndefined();
    expect(executionOrder).toEqual(['first-to-run (failing)', 'second-to-run (succeeding)']);
  });

  it('collects multiple errors and rejects with AggregateError after all callbacks have executed, supporting async rejections', async () => {
    const executionOrder: string[] = [];
    const story = composeStory(
      { render: () => {} },
      {},
      {
        // Registered 2nd: will execute 1st in reverse order
        renderToCanvas: () => async () => {
          executionOrder.push('first');
          throw new Error('async error 1');
        },
        // Registered 1st: will execute 2nd in reverse order
        beforeEach: () => () => {
          executionOrder.push('second');
          throw new Error('sync error 2');
        },
      }
    );

    await story.run({ canvasElement: {} as HTMLElement });

    let caughtError: unknown;
    try {
      await cleanupStories();
    } catch (e) {
      caughtError = e;
    }

    expect(executionOrder).toEqual(['first', 'second']);
    expect(caughtError).toBeInstanceOf(AggregateError);
    expect((caughtError as AggregateError).message).toBe('Cleanups failed with multiple errors');
    expect((caughtError as AggregateError).errors.map((e: Error) => e.message)).toEqual([
      'async error 1',
      'sync error 2',
    ]);

    // Repeated call is safe and does not re-throw old errors
    await expect(cleanupStories()).resolves.toBeUndefined();
  });

  it('runs all callbacks even when earlier callbacks fail and intermediate callbacks succeed', async () => {
    const executionOrder: string[] = [];
    const story = composeStory(
      { render: () => {} },
      {},
      {
        renderToCanvas: () => async () => {
          executionOrder.push('first (failing async)');
          throw new Error('async error 1');
        },
        beforeEach: [
          () => () => {
            executionOrder.push('third (failing sync)');
            throw new Error('sync error 2');
          },
          () => () => {
            executionOrder.push('second (succeeding)');
          },
        ],
      }
    );

    await story.run({ canvasElement: {} as HTMLElement });

    let caughtError: unknown;
    try {
      await cleanupStories();
    } catch (e) {
      caughtError = e;
    }

    expect(executionOrder).toEqual([
      'first (failing async)',
      'second (succeeding)',
      'third (failing sync)',
    ]);
    expect(caughtError).toBeInstanceOf(AggregateError);
    expect((caughtError as AggregateError).message).toBe('Cleanups failed with multiple errors');
    expect((caughtError as AggregateError).errors.map((e: Error) => e.message)).toEqual([
      'async error 1',
      'sync error 2',
    ]);

    // Repeated call is safe and does not re-throw old errors or re-run callbacks
    await expect(cleanupStories()).resolves.toBeUndefined();
    expect(executionOrder).toEqual([
      'first (failing async)',
      'second (succeeding)',
      'third (failing sync)',
    ]);
  });

  it('is safe to call when no cleanups are registered', async () => {
    await expect(cleanupStories()).resolves.toBeUndefined();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  Args,
  ArgsEnhancer,
  NormalizedComponentAnnotations,
  NormalizedStoryAnnotations,
  PreparedStory,
  ProjectAnnotations,
  Renderer,
  SBScalarType,
  StoryContext,
} from 'storybook/internal/types';

import { ArgTypesRemovedFromStoryContextError } from 'storybook/internal/preview-errors';

import type { UserEventObject } from 'storybook/test';

import { Tag } from '../../../../shared/constants/tags.ts';
import { HooksContext, addons } from '../../addons/index.ts';
import { UNTARGETED } from '../args.ts';
import { inferControls } from '../inferControls.ts';
import { composeConfigs } from './composeConfigs.ts';
import { normalizeProjectAnnotations } from './normalizeProjectAnnotations.ts';
import { prepareContext, prepareMeta, prepareStory as realPrepareStory } from './prepareStory.ts';

const id = 'id';
const name = 'name';
const title = 'title';
const render = () => {};
const moduleExport = {};

const stringType: SBScalarType = { name: 'string' };
const numberType: SBScalarType = { name: 'number' };
const booleanType: SBScalarType = { name: 'boolean' };

// Normalize the project annotations to mimick live behavior
export function prepareStory<TRenderer extends Renderer>(
  storyAnnotations: NormalizedStoryAnnotations<TRenderer>,
  componentAnnotations: NormalizedComponentAnnotations<TRenderer>,
  projectAnnotations: ProjectAnnotations<TRenderer>
): PreparedStory<TRenderer> {
  return realPrepareStory(
    storyAnnotations,
    componentAnnotations,
    normalizeProjectAnnotations(composeConfigs([projectAnnotations]))
  );
}
// Extra fields that must be added to the story context after enhancers
const addExtraContext = (
  context: PreparedStory & Pick<StoryContext, 'args' | 'globals'>
): StoryContext => {
  const extraContext: StoryContext = {
    ...context,
    hooks: new HooksContext(),
    viewMode: 'story' as const,
    reporting: {
      reports: [],
      addReport: vi.fn(),
    },
    loaded: {},
    mount: vi.fn(),
    abortSignal: new AbortController().signal,
    canvasElement: {},
    step: vi.fn(),
    context: null! as StoryContext,
    canvas: null!,
    userEvent: {} as UserEventObject,
    globalTypes: {},
  };
  extraContext.context = extraContext;
  return extraContext;
};

describe('prepareStory', () => {
  describe('tags', () => {
    it('story tags override component', () => {
      const { tags } = prepareStory(
        { id, name, tags: ['story-1', 'story-2'], moduleExport },
        {
          id,
          title,
          tags: ['component-1', 'component-2'],
        },
        { render }
      );

      expect(tags).toEqual([Tag.DEV, Tag.TEST, 'component-1', 'component-2', 'story-1', 'story-2']);
    });

    it('component tags work if story are unset', () => {
      const { tags } = prepareStory(
        { id, name, moduleExport },
        {
          id,
          title,
          tags: ['component-1', 'component-2'],
        },
        { render }
      );

      expect(tags).toEqual([Tag.DEV, Tag.TEST, 'component-1', 'component-2']);
    });

    it('sets a value even if annotations do not have tags', () => {
      const { tags } = prepareStory({ id, name, moduleExport }, { id, title }, { render });

      expect(tags).toEqual([Tag.DEV, Tag.TEST]);
    });
  });

  describe('parameters', () => {
    it('are combined in the right order', () => {
      const { parameters } = prepareStory(
        { id, name, parameters: { a: 'story', nested: { z: 'story' } }, moduleExport },
        {
          id,
          title,
          parameters: {
            a: { name: 'component' },
            b: { name: 'component' },
            nested: { z: { name: 'component' }, y: { name: 'component' } },
            throwPlayFunctionExceptions: false,
          },
        },
        {
          render,
          parameters: {
            a: { name: 'global' },
            b: { name: 'global' },
            c: { name: 'global' },
            nested: { z: { name: 'global' }, x: { name: 'global' } },
            throwPlayFunctionExceptions: false,
          },
        }
      );

      expect(parameters).toEqual(
        expect.objectContaining({
          __isArgsStory: false,
          a: 'story',
          b: { name: 'component' },
          c: { name: 'global' },
          nested: { z: 'story', y: { name: 'component' }, x: { name: 'global' } },
        })
      );
    });

    it('sets a value even if annotations do not have parameters', () => {
      const { parameters } = prepareStory(
        { id, name, moduleExport },
        { id, title },
        { render: (args: any) => {} }
      );

      expect(parameters).toEqual(expect.objectContaining({ __isArgsStory: true }));
    });

    it('does not set `__isArgsStory` if `render` does not take args', () => {
      const { parameters } = prepareStory(
        { id, name, moduleExport },
        { id, title },
        { render: () => {} }
      );

      expect(parameters).toEqual(expect.objectContaining({ __isArgsStory: false }));
    });

    it('filters manual controls for stories whose render does not take args', () => {
      const prepared = prepareStory(
        {
          id,
          name,
          moduleExport,
          parameters: { controls: { include: ['visible', 'excluded'], exclude: ['excluded'] } },
        },
        {
          id,
          title,
          argTypes: {
            visible: { name: 'visible', control: 'text' },
            excluded: { name: 'excluded', control: 'boolean' },
            hidden: { name: 'hidden', control: 'text' },
          },
        },
        { render, argTypesEnhancers: [inferControls] }
      );
      expect(prepared.parameters.__isArgsStory).toBe(false);
      expect(Object.keys(prepared.argTypes)).toEqual(['visible']);
    });

    it('filters manual controls for a story that mounts from play without a render function', () => {
      const prepared = prepareStory(
        {
          id,
          name,
          moduleExport,
          play: async ({ mount }) => {
            await mount();
          },
          parameters: { controls: { include: ['visible'] } },
          argTypes: {
            visible: { name: 'visible', control: 'text' },
            hidden: { name: 'hidden', control: 'boolean' },
          },
        },
        { id, title },
        { argTypesEnhancers: [inferControls] }
      );

      expect(prepared.usesMount).toBe(true);
      expect(prepared.parameters.__isArgsStory).toBe(false);
      expect(prepared.argTypes).toEqual({ visible: { name: 'visible', control: 'text' } });
    });

    it('sets `__hasSourceTransform` only for a story with a `docs.source.transform`', () => {
      const withTransform = prepareStory(
        { id, name, moduleExport, parameters: { docs: { source: { transform: () => '' } } } },
        { id, title },
        { render: () => {} }
      );
      const without = prepareStory({ id, name, moduleExport }, { id, title }, { render: () => {} });

      expect(withTransform.parameters.__hasSourceTransform).toBe(true);
      expect(without.parameters).not.toHaveProperty('__hasSourceTransform');
    });
  });

  describe('args/initialArgs', () => {
    it('are combined in the right order', () => {
      const { initialArgs } = prepareStory(
        { id, name, args: { a: 'story', nested: { z: 'story' } }, moduleExport },
        {
          id,
          title,
          args: {
            a: 'component',
            b: 'component',
            nested: { z: 'component', y: 'component' },
          },
        },
        {
          render,
          args: {
            a: 'global',
            b: 'global',
            c: 'global',
            nested: { z: 'global', x: 'global' },
          },
        }
      );

      expect(initialArgs).toEqual({
        a: 'story',
        b: 'component',
        c: 'global',
        nested: { z: 'story' },
      });
    });

    it('can be overridden by `undefined`', () => {
      const { initialArgs } = prepareStory(
        { id, name, args: { a: undefined }, moduleExport },
        { id, title, args: { a: 'component' } },
        { render }
      );
      expect(initialArgs).toEqual({ a: undefined });
    });

    it('sets a value even if annotations do not have args', () => {
      const { initialArgs } = prepareStory({ id, name, moduleExport }, { id, title }, { render });

      expect(initialArgs).toEqual({});
    });

    describe('argsEnhancers', () => {
      it('are applied in the right order', () => {
        const run: number[] = [];
        const enhancerOne: ArgsEnhancer<Renderer> = () => {
          run.push(1);
          return {};
        };
        const enhancerTwo: ArgsEnhancer<Renderer> = () => {
          run.push(2);
          return {};
        };

        prepareStory(
          { id, name, moduleExport },
          { id, title },
          { render, argsEnhancers: [enhancerOne, enhancerTwo] }
        );

        expect(run).toEqual([1, 2]);
      });

      it('allow you to add args', () => {
        const enhancer = vi.fn(() => ({ c: 'd' }));

        const { initialArgs } = prepareStory(
          { id, name, args: { a: 'b' }, moduleExport },
          { id, title },
          { render, argsEnhancers: [enhancer] }
        );

        expect(enhancer).toHaveBeenCalledWith(expect.objectContaining({ initialArgs: { a: 'b' } }));
        expect(initialArgs).toEqual({ a: 'b', c: 'd' });
      });

      it('passes result of earlier enhancers into subsequent ones, and composes their output', () => {
        const enhancerOne = vi.fn(() => ({ b: 'B' }));
        const enhancerTwo = vi.fn(({ initialArgs }) =>
          Object.entries(initialArgs).reduce(
            (acc, [key, val]) => ({ ...acc, [key]: `enhanced ${val}` }),
            {}
          )
        );
        const enhancerThree = vi.fn(() => ({ c: 'C' }));

        const { initialArgs } = prepareStory(
          { id, name, args: { a: 'A' }, moduleExport },
          { id, title },
          { render, argsEnhancers: [enhancerOne, enhancerTwo, enhancerThree] }
        );

        expect(enhancerOne).toHaveBeenCalledWith(
          expect.objectContaining({ initialArgs: { a: 'A' } })
        );
        expect(enhancerTwo).toHaveBeenCalledWith(
          expect.objectContaining({ initialArgs: { a: 'A', b: 'B' } })
        );
        expect(enhancerThree).toHaveBeenCalledWith(
          expect.objectContaining({ initialArgs: { a: 'enhanced A', b: 'enhanced B' } })
        );
        expect(initialArgs).toEqual({
          a: 'enhanced A',
          b: 'enhanced B',
          c: 'C',
        });
      });
    });
  });

  describe('argTypes', () => {
    it('are combined in the right order', () => {
      const { argTypes } = prepareStory(
        {
          id,
          name,
          argTypes: {
            a: { name: 'a-story', type: booleanType },
            nested: { name: 'nested', type: booleanType, a: 'story' },
          },
          moduleExport,
        },
        {
          id,
          title,
          argTypes: {
            a: { name: 'a-component', type: stringType },
            b: { name: 'b-component', type: stringType },
            nested: { name: 'nested', type: booleanType, a: 'component', b: 'component' },
          },
        },
        {
          render,
          argTypes: {
            a: { name: 'a-global', type: numberType },
            b: { name: 'b-global', type: numberType },
            c: { name: 'c-global', type: numberType },
            nested: { name: 'nested', type: booleanType, a: 'global', b: 'global', c: 'global' },
          },
        }
      );

      expect(argTypes).toEqual({
        a: { name: 'a-story', type: booleanType },
        b: { name: 'b-component', type: stringType },
        c: { name: 'c-global', type: numberType },
        nested: { name: 'nested', type: booleanType, a: 'story', b: 'component', c: 'global' },
      });
    });
    describe('argTypesEnhancers', () => {
      it('allows you to alter argTypes when stories are added', () => {
        const enhancer = vi.fn((context) => ({ ...context.argTypes, c: { name: 'd' } }));
        const { argTypes } = prepareStory(
          { id, name, argTypes: { a: { name: 'b' } }, moduleExport },
          { id, title },
          { render, argTypesEnhancers: [enhancer] }
        );

        expect(enhancer).toHaveBeenCalledWith(
          expect.objectContaining({ argTypes: { a: { name: 'b' } } })
        );
        expect(argTypes).toEqual({ a: { name: 'b' }, c: { name: 'd' } });
      });

      it('does not merge argType enhancer results', () => {
        const enhancer = vi.fn(() => ({ c: { name: 'd' } }));
        const { argTypes } = prepareStory(
          { id, name, argTypes: { a: { name: 'b' } }, moduleExport },
          { id, title },
          { render, argTypesEnhancers: [enhancer] }
        );

        expect(enhancer).toHaveBeenCalledWith(
          expect.objectContaining({ argTypes: { a: { name: 'b' } } })
        );
        expect(argTypes).toEqual({ c: { name: 'd' } });
      });

      it('recursively passes argTypes to successive enhancers', () => {
        const firstEnhancer = vi.fn((context) => ({ ...context.argTypes, c: { name: 'd' } }));
        const secondEnhancer = vi.fn((context) => ({ ...context.argTypes, e: { name: 'f' } }));
        const { argTypes } = prepareStory(
          { id, name, argTypes: { a: { name: 'b' } }, moduleExport },
          { id, title },
          { render, argTypesEnhancers: [firstEnhancer, secondEnhancer] }
        );

        expect(firstEnhancer).toHaveBeenCalledWith(
          expect.objectContaining({ argTypes: { a: { name: 'b' } } })
        );
        expect(secondEnhancer).toHaveBeenCalledWith(
          expect.objectContaining({ argTypes: { a: { name: 'b' }, c: { name: 'd' } } })
        );
        expect(argTypes).toEqual({ a: { name: 'b' }, c: { name: 'd' }, e: { name: 'f' } });
      });
    });
  });

  describe('globals => storyGlobals', () => {
    it('are combined in the right order', () => {
      const { storyGlobals } = prepareStory(
        {
          id,
          name,
          globals: {
            a: 'a-story',
            b: 'b-story',
          },
          moduleExport,
        },
        {
          id,
          title,
          globals: {
            a: 'a-component',
            c: 'c-component',
          },
        },
        { render }
      );

      expect(storyGlobals).toEqual({
        a: 'a-story',
        b: 'b-story',
        c: 'c-component',
      });
    });
  });

  describe('applyLoaders', () => {
    const abortSignal = new AbortController().signal;
    it('awaits the result of a loader', async () => {
      const loader = vi.fn(async () => new Promise((r) => setTimeout(() => r({ foo: 7 }), 100)));
      const { applyLoaders } = prepareStory(
        { id, name, loaders: [loader as any], moduleExport },
        { id, title },
        { render }
      );

      const storyContext = { abortSignal } as StoryContext;
      const loaded = await applyLoaders(storyContext);

      expect(loader).toHaveBeenCalledWith(storyContext);
      expect(loaded).toMatchInlineSnapshot(`
        {
          "foo": 7,
        }
      `);
    });

    it('loaders are composed in the right order', async () => {
      const globalLoader = async () => ({ foo: 1, bar: 1, baz: 1 });
      const componentLoader = async () => ({ foo: 3, bar: 3 });
      const storyLoader = async () => ({ foo: 5 });

      const { applyLoaders } = prepareStory(
        { id, name, loaders: [storyLoader], moduleExport },
        { id, title, loaders: [componentLoader] },
        { render, loaders: [globalLoader] }
      );

      expect(await applyLoaders({ abortSignal } as StoryContext)).toMatchInlineSnapshot(`
        {
          "bar": 3,
          "baz": 1,
          "foo": 5,
        }
      `);
    });

    it('later loaders override earlier loaders', async () => {
      const loaders: any[] = [
        async () => new Promise((r) => setTimeout(() => r({ foo: 7 }), 100)),
        async () => new Promise((r) => setTimeout(() => r({ foo: 3 }), 50)),
      ];

      const { applyLoaders } = prepareStory(
        { id, name, loaders, moduleExport },
        { id, title },
        { render }
      );

      expect(await applyLoaders({ abortSignal: abortSignal } as StoryContext))
        .toMatchInlineSnapshot(`
        {
          "foo": 3,
        }
      `);
    });
  });

  describe('undecoratedStoryFn', () => {
    it('args are mapped by argTypes[x].mapping', () => {
      const renderMock = vi.fn();
      const story = prepareStory(
        {
          id,
          name,
          argTypes: {
            one: { name: 'one', type: { name: 'string' }, mapping: { 1: 'mapped' } },
            two: { name: 'two', type: { name: 'string' }, mapping: { 1: 'no match' } },
          },
          args: { one: 1, two: 2, three: 3 },
          moduleExport,
        },
        { id, title },
        { render: renderMock }
      );

      const context = prepareContext({ args: story.initialArgs, globals: {}, ...story });
      story.undecoratedStoryFn(addExtraContext(context));
      expect(renderMock).toHaveBeenCalledWith(
        { one: 'mapped', two: 2, three: 3 },
        expect.objectContaining({ args: { one: 'mapped', two: 2, three: 3 } })
      );
    });
  });

  describe('storyFn', () => {
    it('produces a story with inherited decorators applied', () => {
      const renderMock = vi.fn();
      const globalDecorator = vi.fn((s) => s());
      const componentDecorator = vi.fn((s) => s());
      const storyDecorator = vi.fn((s) => s());
      const story = prepareStory(
        {
          id,
          name,
          decorators: [storyDecorator],
          parameters: {},
          globals: {},
          moduleExport,
        },
        { id, title, decorators: [componentDecorator] },
        { render: renderMock, decorators: [globalDecorator] }
      );

      addons.setChannel({ on: vi.fn(), removeListener: vi.fn() } as any);
      const hooks = new HooksContext();
      story.unboundStoryFn({ args: story.initialArgs, hooks, ...story } as any);

      expect(globalDecorator).toHaveBeenCalled();
      expect(componentDecorator).toHaveBeenCalled();
      expect(storyDecorator).toHaveBeenCalled();
      expect(renderMock).toHaveBeenCalled();

      hooks.clean();
    });

    it('prepared context is applied to decorators', () => {
      const renderMock = vi.fn();
      let ctx1;
      let ctx2;
      let ctx3;

      const globalDecorator = vi.fn((fn, ctx) => {
        ctx1 = ctx;
        return fn();
      });
      const componentDecorator = vi.fn((fn, ctx) => {
        ctx2 = ctx;
        return fn();
      });
      const storyDecorator = vi.fn((fn, ctx) => {
        ctx3 = ctx;
        return fn();
      });
      const story = prepareStory(
        {
          id,
          name,
          argTypes: {
            one: { name: 'one', type: { name: 'string' }, mapping: { 1: 'mapped-1' } },
          },
          args: { one: 1 },
          decorators: [storyDecorator],
          moduleExport,
        },
        { id, title, decorators: [componentDecorator] },
        { render: renderMock, decorators: [globalDecorator] }
      );

      const hooks = new HooksContext();
      const context = prepareContext({ args: story.initialArgs, globals: {}, ...story });
      story.unboundStoryFn(addExtraContext(context));

      expect(ctx1).toMatchObject({ unmappedArgs: { one: 1 }, args: { one: 'mapped-1' } });
      expect(ctx2).toMatchObject({ unmappedArgs: { one: 1 }, args: { one: 'mapped-1' } });
      expect(ctx3).toMatchObject({ unmappedArgs: { one: 1 }, args: { one: 'mapped-1' } });

      hooks.clean();
    });
  });

  describe('argTypes in the context of decorators and render functions', () => {
    const argTypes = { one: { name: 'one', type: { name: 'string' as const } } };

    const renderStory = (
      story: PreparedStory,
      render: (context: StoryContext) => unknown = story.unboundStoryFn
    ) => {
      const hooks = new HooksContext();
      const context = prepareContext({ args: story.initialArgs, globals: {}, ...story });
      try {
        return render({ ...addExtraContext(context), hooks });
      } finally {
        hooks.clean();
      }
    };

    beforeEach(() => {
      addons.setChannel({ on: vi.fn(), removeListener: vi.fn() } as any);
    });

    it('throws when a decorator reads argTypes', () => {
      const story = prepareStory(
        { id, name, argTypes, decorators: [(storyFn, context) => context.argTypes], moduleExport },
        { id, title },
        { render }
      );

      expect(() => renderStory(story)).toThrow(ArgTypesRemovedFromStoryContextError);
    });

    it('throws when a render function reads argTypes', () => {
      const story = prepareStory(
        { id, name, argTypes, render: (args, context) => context.argTypes, moduleExport },
        { id, title },
        {}
      );

      expect(() => renderStory(story)).toThrow(ArgTypesRemovedFromStoryContextError);
      expect(() => renderStory(story, story.undecoratedStoryFn)).toThrow(
        ArgTypesRemovedFromStoryContextError
      );
    });

    it('throws when a decorator reads argTypes under a framework decorator applicator', () => {
      const story = prepareStory(
        { id, name, argTypes, decorators: [(storyFn, context) => context.argTypes], moduleExport },
        { id, title },
        {
          render,
          applyDecorators: (storyFn, decorators) =>
            decorators.reduce(
              (decorated, decorator) => (context) =>
                decorator((update) => decorated({ ...context, ...update }), context),
              storyFn
            ),
        }
      );

      expect(() => renderStory(story)).toThrow(ArgTypesRemovedFromStoryContextError);
    });

    it('lets a framework decorator applicator identify a decorator by its originalFn', () => {
      const decorator = vi.fn((storyFn) => storyFn());
      let received: unknown[] = [];
      prepareStory(
        { id, name, decorators: [decorator], moduleExport },
        { id, title },
        {
          render,
          applyDecorators: (storyFn, decorators) => {
            received = decorators;
            return storyFn;
          },
        }
      );

      expect(received).toEqual([expect.objectContaining({ originalFn: decorator })]);
    });

    it('lets a decorator pass its context on to the story function', () => {
      const story = prepareStory(
        {
          id,
          name,
          argTypes,
          args: { one: 'initial' },
          decorators: [(storyFn, context) => storyFn(context)],
          render: (args, context) => [args, 'argTypes' in context],
          moduleExport,
        },
        { id, title },
        {}
      );

      expect(renderStory(story)).toEqual([{ one: 'initial' }, false]);
    });

    it('keeps argTypes hidden when an outer decorator updates the context', () => {
      const story = prepareStory(
        {
          id,
          name,
          argTypes,
          args: { one: 'initial' },
          decorators: [
            (storyFn, context) => [context.args, 'argTypes' in context, storyFn()],
            (storyFn) => storyFn({ args: { one: 'updated' } }),
          ],
          render: (args, context) => [args, 'argTypes' in context],
          moduleExport,
        },
        { id, title },
        {}
      );

      expect(renderStory(story)).toEqual([{ one: 'updated' }, false, [{ one: 'updated' }, false]]);
    });
  });

  describe('mapping', () => {
    it('maps labels to values in prepareContext', () => {
      const story = prepareStory(
        {
          id,
          name,
          argTypes: {
            one: { name: 'one', mapping: { 1: 'mapped-1' } },
          },
          moduleExport,
        },
        { id, title },
        { render: vi.fn() as any }
      );

      const context = prepareContext({ args: { one: 1 }, globals: {}, ...story });
      expect(context).toMatchObject({
        args: { one: 'mapped-1' },
      });
    });

    it('maps arrays of labels to values in prepareContext', () => {
      const story = prepareStory(
        {
          id,
          name,
          argTypes: {
            one: { name: 'one', mapping: { 1: 'mapped-1' } },
          },
          moduleExport,
        },
        { id, title },
        { render: vi.fn() as any }
      );

      const context = prepareContext({
        args: { one: [1, 1] },
        globals: {},
        ...story,
      });
      expect(context).toMatchObject({
        args: { one: ['mapped-1', 'mapped-1'] },
      });
    });
  });

  it('filters out targeted args', () => {
    const renderMock = vi.fn();
    const firstStory = prepareStory(
      {
        id,
        name,
        args: { a: 1, b: 2 },
        argTypes: { b: { name: 'b', target: 'foo' } },
        moduleExport,
      },
      { id, title },
      { render: renderMock }
    );

    const context = prepareContext({ args: firstStory.initialArgs, globals: {}, ...firstStory });
    firstStory.unboundStoryFn(addExtraContext(context));
    expect(renderMock).toHaveBeenCalledWith(
      { a: 1 },
      expect.objectContaining({ args: { a: 1 }, allArgs: { a: 1, b: 2 } })
    );
  });

  it('filters out conditional args', () => {
    const renderMock = vi.fn();
    const firstStory = prepareStory(
      {
        id,
        name,
        args: { a: 1, b: 2 },
        argTypes: { b: { name: 'b', if: { arg: 'a', truthy: false } } },
        moduleExport,
      },
      { id, title },
      { render: renderMock }
    );

    const context = prepareContext({ args: firstStory.initialArgs, globals: {}, ...firstStory });
    firstStory.unboundStoryFn(addExtraContext(context));
    expect(renderMock).toHaveBeenCalledWith(
      { a: 1 },
      expect.objectContaining({ args: { a: 1 }, allArgs: { a: 1, b: 2 } })
    );
  });

  it('adds argsByTarget to context', () => {
    const renderMock = vi.fn();
    const firstStory = prepareStory(
      {
        id,
        name,
        args: { a: 1, b: 2 },
        argTypes: { b: { name: 'b', target: 'foo' } },
        moduleExport,
      },
      { id, title },
      { render: renderMock }
    );

    const context = prepareContext({ args: firstStory.initialArgs, globals: {}, ...firstStory });
    firstStory.unboundStoryFn(addExtraContext(context));
    expect(renderMock).toHaveBeenCalledWith(
      { a: 1 },
      expect.objectContaining({ argsByTarget: { [UNTARGETED]: { a: 1 }, foo: { b: 2 } } })
    );
  });

  it('always sets args, even when all are targetted', () => {
    const renderMock = vi.fn();
    const firstStory = prepareStory(
      {
        id,
        name,
        args: { b: 2 },
        argTypes: { b: { name: 'b', target: 'foo' } },
        moduleExport,
      },
      { id, title },
      { render: renderMock }
    );

    const context = prepareContext({ args: firstStory.initialArgs, globals: {}, ...firstStory });
    firstStory.unboundStoryFn(addExtraContext(context));
    expect(renderMock).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ argsByTarget: { foo: { b: 2 } } })
    );
  });

  it('always sets args, even when none are set for the story', () => {
    const renderMock = vi.fn();
    const firstStory = prepareStory(
      {
        id,
        name,
        moduleExport,
      },
      { id, title },
      { render: renderMock }
    );

    const context = prepareContext({ args: firstStory.initialArgs, globals: {}, ...firstStory });
    firstStory.unboundStoryFn(addExtraContext(context));
    expect(renderMock).toHaveBeenCalledWith({}, expect.objectContaining({ argsByTarget: {} }));
  });

  describe('with `FEATURES.docgenServer`', () => {
    beforeEach(() => {
      vi.stubGlobal('FEATURES', { docgenServer: true });
    });

    it('skips second-pass argTypes enhancers so args are not inferred in prepareStory', () => {
      const { argTypes } = prepareStory(
        {
          id,
          name,
          args: { size: 'large', label: 'Button' },
          moduleExport,
        },
        {
          id,
          title,
          argTypes: { backgroundColor: { name: 'backgroundColor', control: 'color' } },
        },
        { render }
      );

      expect(argTypes.backgroundColor).toEqual({ name: 'backgroundColor', control: 'color' });
      expect(argTypes.size).toBeUndefined();
      expect(argTypes.label).toBeUndefined();
    });

    it('keeps user-authored control overrides without inferring types from args', () => {
      const { argTypes } = prepareStory(
        {
          id,
          name,
          args: { size: 'large' },
          moduleExport,
        },
        {
          id,
          title,
          argTypes: { size: { name: 'size', control: 'select' } },
        },
        { render }
      );

      expect(argTypes.size).toEqual({ name: 'size', control: 'select' });
      expect(argTypes.size?.type).toBeUndefined();
    });
  });
});

describe('playFunction', () => {
  it('awaits play if defined', async () => {
    const inner = vi.fn();
    const play = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 0)); // Ensure this puts an async boundary in
      inner();
    });
    const { playFunction } = prepareStory(
      { id, name, play, moduleExport },
      { id, title },
      { render }
    );

    await playFunction?.({} as StoryContext);
    expect(play).toHaveBeenCalled();
    expect(inner).toHaveBeenCalled();
  });

  it('provides step via runStep', async () => {
    const stepPlay = vi.fn((context) => {
      expect(context).not.toBeUndefined();
      expect(context.step).toEqual(expect.any(Function));
    });
    const play = vi.fn(async ({ step }) => {
      await step('label', stepPlay);
    });
    const runStep = vi.fn((label, p, c) => p(c));
    const { playFunction, runStep: preparedRunStep } = prepareStory(
      { id, name, play, moduleExport },
      { id, title },
      { render, runStep }
    );

    const context: Partial<StoryContext> = {
      step: (label, playFn) => preparedRunStep(label, playFn, context as StoryContext),
    };
    await playFunction?.(context as StoryContext);
    expect(play).toHaveBeenCalled();
    expect(stepPlay).toHaveBeenCalled();
    expect(runStep).toBeCalledWith('label', expect.any(Function), expect.any(Object));
  });
});

describe('moduleExport', () => {
  it('are carried through from the story annotations', () => {
    const storyObj = {};
    const story = prepareStory({ id, name, moduleExport: storyObj }, { id, title }, { render });
    expect(story.moduleExport).toBe(storyObj);
  });
});

describe('prepareMeta', () => {
  it('preserves component argTypes with meta-level controls filters', () => {
    const argTypes = {
      label: { name: 'label', type: stringType },
      disabled: { name: 'disabled', type: booleanType },
    };
    const prepared = prepareMeta(
      { id, title, argTypes, parameters: { controls: { exclude: ['disabled'] } } },
      normalizeProjectAnnotations(
        composeConfigs([{ render: (args: Args) => args, argTypesEnhancers: [inferControls] }])
      ),
      moduleExport
    );

    expect(prepared.parameters.__isArgsStory).toBeUndefined();
    expect(prepared.argTypes).toEqual(argTypes);
  });

  it('returns a similar object as prepareStory', () => {
    const meta = {
      id,
      title,
      moduleExport,
      tags: ['some-tag'],
      parameters: {
        a: { name: 'component' },
        b: { name: 'component' },
        nested: { z: { name: 'component' }, y: { name: 'component' } },
      },
      args: {
        a: 'component',
        b: 'component',
        nested: { z: 'component', y: 'component' },
      },
      argTypes: {
        a: { name: 'a-story', type: booleanType },
        nested: { name: 'nested', type: booleanType, a: 'story' },
      },
    };

    // omitting the properties from preparedStory that are not in preparedMeta
    const {
      name: storyName,
      applyLoaders,
      applyBeforeEach,
      applyAfterEach,
      originalStoryFn,
      unboundStoryFn,
      undecoratedStoryFn,
      playFunction,
      runStep,
      mount,
      renderToCanvas,
      testingLibraryRender,
      usesMount,
      ...preparedStory
    } = prepareStory({ id, name, moduleExport }, meta, { render });

    const preparedMeta = prepareMeta(
      meta,
      normalizeProjectAnnotations(composeConfigs([{ render }])),
      {}
    );

    // prepareMeta doesn't explicitly set this parameter to false
    preparedMeta.parameters.__isArgsStory = false;

    expect(preparedMeta).toEqual(preparedStory);
  });
});

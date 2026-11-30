//* @vitest-environment happy-dom */
import { describe, expect, expectTypeOf, test, vi } from 'vitest';
import { testType } from 'type-plus';

import { getCoreAnnotations, hasCoreAnnotations } from './core-annotations.ts';
import * as legacyDefault from './__testfixtures__/legacy-preview-default.ts';
import * as legacyNamed from './__testfixtures__/legacy-preview-named.ts';
import {
  type PreviewAddon,
  type Story,
  definePreview,
  definePreviewAddon,
  getStoryChildren,
} from './csf-factories.ts';
import type { ProjectAnnotations, Renderer, Tag } from './story.ts';

interface Addon1Types {
  parameters: { foo?: { value: string } };
}

const addon = definePreviewAddon<Addon1Types>({});

interface Addon2Types {
  parameters: { bar?: { value: string } };
}

const addon2 = definePreviewAddon<Addon2Types>({});

const preview = definePreview({ addons: [addon, addon2], renderToCanvas: () => {} });

const meta = preview.type<{ args: { label: string } }>().meta({
  args: { label: 'foo' },
  render: ({ label }) => 'hello' + label,
});

test('addon parameters are inferred', () => {
  const MyStory = meta.story({
    parameters: {
      foo: {
        value: '1',
      },
      bar: {
        value: '1',
      },
    },
  });
  const MyStory2 = meta.story({
    parameters: {
      foo: {
        // @ts-expect-error can not assign numbers to strings
        value: 1,
      },
      bar: {
        // @ts-expect-error can not assign numbers to strings
        value: 1,
      },
    },
  });
});

test('a story keeps the tags that the story it extends removes from the meta', () => {
  const taggedMeta = preview.meta({ tags: ['autodocs'], render: () => 'hello' });
  const Parent = taggedMeta.story({ tags: ['!autodocs'] });
  const Child = Parent.extend({ tags: ['child'] });

  expect(Child.composed.tags).not.toContain('autodocs');
  expect(Child.composed.tags).toContain('child');
});

describe('legacy preview annotation namespaces', () => {
  test('keep factory addon types when mixed with factory addons', () => {
    const mixedPreview = definePreview({
      addons: [legacyDefault, legacyNamed, addon],
      renderToCanvas: () => {},
    });
    const mixedMeta = mixedPreview.meta({ parameters: { foo: { value: 'typed' } } });

    mixedMeta.story({
      parameters: {
        foo: {
          // @ts-expect-error factory addon parameter types remain enforced
          value: 1,
        },
      },
    });

    expect(mixedPreview.composed.parameters).toMatchObject({
      legacyDefault: true,
      legacyNamed: true,
    });
  });

  test('do not collapse preview types when used without factory addons', () => {
    const legacyPreview = definePreview({
      addons: [legacyDefault],
      renderToCanvas: () => {},
    });

    legacyPreview.meta({ parameters: { layout: 'centered' } });
  });

  test('uncalled addon factories are rejected', () => {
    definePreview({
      // @ts-expect-error the factory must be called
      addons: [() => addon],
      renderToCanvas: () => {},
    });
  });
});

interface GlobalsAddonTypes {
  globals: { theme: 'light' | 'dark'; locale: 'en' | 'fr' };
}

const globalsAddon = definePreviewAddon<GlobalsAddonTypes>({});
const globalsPreview = definePreview({ addons: [globalsAddon], renderToCanvas: () => {} });
const globalsMeta = globalsPreview.type<{ args: { label: string } }>().meta({
  args: { label: 'foo' },
  render: ({ label }) => 'hello' + label,
});

test('globals overrides may be partial, mirroring args', () => {
  // A story may override a subset of the typed globals (here `theme` without `locale`).
  globalsMeta.story({ globals: { theme: 'dark' } });

  // The same applies to component-level (meta) overrides.
  globalsPreview.type<{ args: { label: string } }>().meta({
    args: { label: 'foo' },
    render: ({ label }) => 'hello' + label,
    globals: { locale: 'fr' },
  });

  // Only the keys become optional — values stay type-checked.
  globalsPreview.type<{ args: { label: string } }>().meta({
    args: { label: 'foo' },
    render: ({ label }) => 'hello' + label,
    // @ts-expect-error theme must be 'light' | 'dark'
    globals: { theme: 'blue' },
  });
});

describe('meta.type<>()', () => {
  test('returns the meta itself', () => {
    expect(meta.type<{ args: { count: number } }>()).toBe(meta);
  });

  test('adds types to the stories created from it', () => {
    const typed = meta.type<{
      args: { count: number };
      parameters: { baz?: { value: string } };
      globals: { tone: 'warm' | 'cool' };
      tags: Array<'a' | 'b'>;
    }>();

    const MyStory = typed.story({
      args: { count: 1 },
      parameters: { foo: { value: '1' }, baz: { value: '1' } },
      globals: { tone: 'warm' },
      tags: ['a'],
      render: ({ label, count }) => {
        expectTypeOf(label).toEqualTypeOf<string>();
        expectTypeOf(count).toEqualTypeOf<number>();
        return label + count;
      },
    });
    expect(MyStory.composed.args).toEqual({ label: 'foo', count: 1 });

    // @ts-expect-error count is required
    typed.story({ args: { label: 'bar' } });
    // @ts-expect-error can not assign numbers to strings
    typed.story({ args: { count: 1 }, parameters: { baz: { value: 1 } } });
    // @ts-expect-error tone must be 'warm' | 'cool'
    typed.story({ args: { count: 1 }, globals: { tone: 'hot' } });
    // @ts-expect-error tags must be 'a' | 'b'
    typed.story({ args: { count: 1 }, tags: ['c'] });
  });

  test('an arg of the meta that is redeclared must be set again', () => {
    // @ts-expect-error label is required, the meta sets it to 'foo'
    meta.type<{ args: { label: 'bar' } }>().story({ args: {} });
    meta.type<{ args: { label: 'bar' } }>().story({ args: { label: 'bar' } });
  });
});

describe('test function', () => {
  test('without overrides', async () => {
    const MyStory = meta.story({ args: { label: 'foo' } });
    const testFn = vi.fn(() => console.log('testFn'));
    const testName = 'should run test';

    // register test
    MyStory.test(testName, testFn);
    const test = getStoryChildren(MyStory).find(({ input }) => input.name === testName)!;
    expect(test.input.args).toEqual({ label: 'foo' });

    // execute test
    await test.run(undefined, testName);
    expect(testFn).toHaveBeenCalled();
  });
  test('with overrides', async () => {
    const MyStory = meta.story({ args: { label: 'foo' } });
    const testFn = vi.fn();
    const testName = 'should run test';

    // register test
    MyStory.test(testName, { args: { label: 'bar' } }, testFn);
    const test = getStoryChildren(MyStory).find(({ input }) => input.name === testName)!;
    expect(test.input.args).toEqual({ label: 'bar' });

    // execute test
    await test.run();
    expect(testFn).toHaveBeenCalled();
  });
});

describe('tags of story.test() children', () => {
  const render = () => 'hello';
  const testFn = () => {};
  const definePlainPreview = (input: ProjectAnnotations<Renderer> & { addons?: PreviewAddon[] }) =>
    definePreview<Renderer, PreviewAddon[]>(input);
  const childOf = <TRenderer extends Renderer>(story: Story<TRenderer>, name: string) =>
    getStoryChildren(story).find(({ input }) => input.name === name)!;

  test('a child inherits the tags of its story when no testTags are set', () => {
    const plainPreview = definePlainPreview({ tags: ['!snapshot'] });
    const Parent = plainPreview.meta({ render }).story({ tags: ['snapshot'] });
    Parent.test('child', testFn);

    expect(Parent.composed.tags).toContain('snapshot');
    expect(childOf(Parent, 'child').composed.tags).toContain('snapshot');
    expect(childOf(Parent, 'child').composed.tags).toContain('test-fn');
  });

  test('a child that removes an inherited tag itself does not keep it', () => {
    const plainPreview = definePlainPreview({});
    const Parent = plainPreview.meta({ render }).story({ tags: ['snapshot'] });
    Parent.test('child', { tags: ['!snapshot'] }, testFn);

    expect(childOf(Parent, 'child').composed.tags).not.toContain('snapshot');
  });

  test('the testTags of an addon apply to the children of a story', () => {
    const snapshotAddon = definePreviewAddon({ tags: ['snapshot'], testTags: ['!snapshot'] });
    const addonPreview = definePlainPreview({ addons: [snapshotAddon] });
    const Parent = addonPreview.meta({ render }).story({});
    Parent.test('first', testFn);
    Parent.test('second', testFn);

    expect(Parent.composed.tags).toContain('snapshot');
    expect(childOf(Parent, 'first').composed.tags).not.toContain('snapshot');
    expect(childOf(Parent, 'second').composed.tags).not.toContain('snapshot');
  });

  test('the testTags of the project apply to the children of a story', () => {
    const projectPreview = definePlainPreview({ testTags: ['!snapshot'] });
    const Parent = projectPreview
      .meta({ render, tags: ['snapshot'] })
      .story({ tags: ['snapshot'] });
    Parent.test('child', testFn);

    expect(Parent.composed.tags).toContain('snapshot');
    expect(childOf(Parent, 'child').composed.tags).not.toContain('snapshot');
  });

  test('the tags of a child override testTags', () => {
    const projectPreview = definePlainPreview({ testTags: ['!snapshot'] });
    const Parent = projectPreview.meta({ render }).story({ tags: ['snapshot'] });
    Parent.test('opts in', { tags: ['snapshot'] }, testFn);
    Parent.test('opts out', testFn);

    expect(childOf(Parent, 'opts in').composed.tags).toContain('snapshot');
    expect(childOf(Parent, 'opts out').composed.tags).not.toContain('snapshot');
  });

  test('testTags do not change the tags of stories', () => {
    const projectPreview = definePlainPreview({ tags: ['snapshot'], testTags: ['!snapshot'] });
    const Story = projectPreview.meta({ render }).story({});
    const Extended = Story.extend({ tags: ['extended'] });

    expect(Story.composed.tags).toContain('snapshot');
    expect(Extended.composed.tags).toEqual(expect.arrayContaining(['snapshot', 'extended']));
  });

  test('project testTags come after addon testTags, and the tags of a child come last', () => {
    const addonA = definePreviewAddon({ tags: ['snapshot'], testTags: ['!snapshot', 'a11y'] });
    const addonB = definePreviewAddon({ testTags: ['!a11y', 'visual'] });
    const conflictPreview = definePlainPreview({
      addons: [addonA, addonB],
      tags: ['a11y'],
      testTags: ['a11y'],
    });
    const Parent = conflictPreview
      .meta({ render, tags: ['visual'] })
      .story({ tags: ['!visual', 'parent'] });
    Parent.test('defaults', testFn);
    Parent.test('own tags', { tags: ['snapshot', '!a11y', '!visual'] }, testFn);

    expect(Parent.composed.tags).toEqual(expect.arrayContaining(['snapshot', 'a11y', 'parent']));
    expect(Parent.composed.tags).not.toContain('visual');

    const defaults = childOf(Parent, 'defaults').composed.tags;
    expect(defaults).toEqual(expect.arrayContaining(['a11y', 'visual', 'parent', 'test-fn']));
    expect(defaults).not.toContain('snapshot');

    const ownTags = childOf(Parent, 'own tags').composed.tags;
    expect(ownTags).toEqual(expect.arrayContaining(['snapshot', 'parent', 'test-fn']));
    expect(ownTags).not.toContain('a11y');
    expect(ownTags).not.toContain('visual');
  });

  test('a child still drops autodocs and keeps test-fn when testTags are set', () => {
    const docsPreview = definePlainPreview({ tags: ['autodocs'], testTags: ['!snapshot'] });
    const Parent = docsPreview.meta({ render }).story({ tags: ['snapshot'] });
    Parent.test('child', testFn);
    Parent.test('with docs', { tags: ['autodocs'] }, testFn);

    expect(Parent.composed.tags).toContain('autodocs');
    expect(Parent.composed.tags).not.toContain('test-fn');
    expect(childOf(Parent, 'child').composed.tags).not.toContain('autodocs');
    expect(childOf(Parent, 'child').composed.tags).toContain('test-fn');
    expect(childOf(Parent, 'with docs').composed.tags).toContain('autodocs');
  });

  test('testTags cannot remove test-fn or add autodocs, like the story index', () => {
    const builtInPreview = definePlainPreview({ testTags: ['!test-fn', 'autodocs'] });
    const Parent = builtInPreview.meta({ render }).story({});
    Parent.test('child', testFn);

    const tags = childOf(Parent, 'child').composed.tags;
    expect(tags).toContain('test-fn');
    expect(tags).not.toContain('autodocs');
  });

  test('testTags only accept tags at the project level', () => {
    definePreviewAddon({ testTags: ['!snapshot'] });
    definePlainPreview({ testTags: ['snapshot', '!snapshot'] });

    // @ts-expect-error testTags is a list of tags
    definePlainPreview({ testTags: 'snapshot' });
    // @ts-expect-error testTags is a list of tags
    definePreviewAddon({ testTags: [1] });
    // @ts-expect-error testTags is only set on the preview or an addon
    preview.meta({ testTags: ['!snapshot'] });
    // @ts-expect-error testTags is only set on the preview or an addon
    meta.story({ testTags: ['!snapshot'] });
  });
});

describe('definePreview composed', () => {
  test('composes the core annotations exactly once and marks the result', () => {
    const previewFactory = definePreview({ renderToCanvas: () => {} });
    const { composed } = previewFactory;

    // The composed result must be flagged so that the StoryStore / portable setProjectAnnotations
    // do not prepend the core annotations a second time (which would double decorators/loaders).
    expect(hasCoreAnnotations(composed)).toBe(true);

    // The core annotations are present (the actions/test addons contribute loaders unconditionally).
    const coreLoaderCount = getCoreAnnotations().flatMap((it) => (it as any).loaders ?? []).length;
    expect(coreLoaderCount).toBeGreaterThan(0);
    expect(composed.loaders).toHaveLength(coreLoaderCount);
  });
});

describe('customize tags type', () => {
  // Customizing tags type enables autocompletion of tags.
  test('with addon', () => {
    const addon = definePreviewAddon<{ tags: Array<'foo' | 'bar' | (string & {})> }>({});
    const preview = definePreview({ addons: [addon] });
    const meta = preview.meta({
      tags: ['foo', 'something-else'],
    });
    meta.story({
      tags: ['foo', 'something-else'],
    });
    testType.canAssign<
      Parameters<typeof preview.meta>[0]['tags'],
      Array<'foo' | 'bar' | (string & {})>
    >(true);
    testType.canAssign<
      Parameters<typeof meta.story>[0] extends object
        ? Parameters<typeof meta.story>[0]['tags']
        : never,
      Array<'foo' | 'bar' | (string & {})>
    >(true);
    testType.canAssign<
      Parameters<typeof meta.story>[0] extends object
        ? Parameters<typeof meta.story>[0]['tags']
        : never,
      Tag[]
    >(true);
    expectTypeOf<NonNullable<Parameters<typeof meta.story>[0]>['tags']>().toEqualTypeOf<
      Array<'foo' | 'bar' | (string & {})> | undefined
    >();
  });
  test('with type method', () => {
    const preview = definePreview({ addons: [] }).type<{
      tags: Array<'foo' | 'bar' | (string & {})>;
    }>();
    const meta = preview.meta({
      tags: ['foo', 'something-else'],
    });
    meta.story({
      tags: ['foo', 'something-else'],
    });
    testType.canAssign<
      Parameters<typeof preview.meta>[0]['tags'],
      Array<'foo' | 'bar' | (string & {})>
    >(true);
    testType.canAssign<
      Parameters<typeof meta.story>[0] extends object
        ? Parameters<typeof meta.story>[0]['tags']
        : never,
      Array<'foo' | 'bar' | (string & {})>
    >(true);
    testType.canAssign<
      Parameters<typeof meta.story>[0] extends object
        ? Parameters<typeof meta.story>[0]['tags']
        : never,
      Tag[]
    >(true);
    expectTypeOf<NonNullable<Parameters<typeof meta.story>[0]>['tags']>().toEqualTypeOf<
      Array<'foo' | 'bar' | (string & {})> | undefined
    >();
  });
  test('with strict tags', () => {
    const preview = definePreview({ addons: [] }).type<{ tags: Array<'foo' | 'bar'> }>();
    const meta = preview.meta({});
    meta.story({ tags: ['foo', 'bar'] });
    meta.story({
      // @ts-expect-error 'baz' is not one of the declared tags
      tags: ['baz'],
    });
  });
});

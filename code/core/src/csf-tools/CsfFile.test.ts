import { type MockInstance, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { logger, once } from 'storybook/internal/node-logger';

import { Tag } from '../shared/constants/tags.ts';

// eslint-disable-next-line depend/ban-dependencies
import yaml from 'js-yaml';
import { dedent } from 'ts-dedent';

import { type CsfOptions, formatCsf, isModuleMock, loadCsf, printCsf } from './CsfFile.ts';
import { parseExpression } from './estree/ast.ts';

expect.addSnapshotSerializer({
  print: (val: any) => yaml.dump(val).trimEnd(),
  test: (val) => typeof val !== 'string' && !(val instanceof Error),
});

const makeTitle = (userTitle?: string) => {
  return userTitle || 'Default Title';
};

const parse = (code: string, includeParameters?: boolean) => {
  const { stories, meta } = loadCsf(code, { makeTitle }).parse();
  const filtered = stories.map(({ exportName, factory, ...story }) => {
    const { parameters, ...rest } = story;
    return includeParameters ? story : rest;
  });
  return { meta, stories: filtered };
};

const transform = (code: string, options: Partial<CsfOptions> = { makeTitle }) => {
  const parsed = loadCsf(code, { ...options, makeTitle }).parse();
  return formatCsf(parsed);
};

describe('CsfFile', () => {
  it('edits its source through editor, program and appendStatement, and their deprecated aliases', () => {
    const csf = loadCsf("export default { title: 'A' };\nexport const B = {};\n", {
      makeTitle,
    }).parse();

    expect(csf._editor).toBe(csf.editor);
    expect(csf._program).toBe(csf.program);
    expect(csf.program.body).toHaveLength(2);
    csf.appendStatement('export const C = {};');
    csf._appendStatement('export const D = {};');
    csf.editor.commit();

    expect(csf.program.body).toHaveLength(4);
    expect(csf.stories.map(({ name }) => name)).toEqual(['B', 'C', 'D']);
  });

  it('tells a CSF factory story from other stories', () => {
    const factoryFile = loadCsf(
      dedent`
        import { config } from '#.storybook/preview';
        const meta = config.meta({ component: 'foo' });
        export const A = meta.story({});
        export const B = A.extend({});
        export { B as C };
      `,
      { makeTitle }
    ).parse();
    const csf3 = loadCsf("export default { title: 'A' };\nexport const A = {};\n", {
      makeTitle,
    }).parse();

    expect(factoryFile.stories.map(({ exportName, factory }) => [exportName, factory])).toEqual([
      ['A', true],
      ['B', true],
      ['C', true],
    ]);
    expect(csf3.stories.map(({ factory }) => factory)).toEqual([false]);
  });

  it('prints an edited CRLF source with CRLF line endings', () => {
    const source = ['export default { title: "foo/bar" };', '', 'export const Story = {};'].join(
      '\r\n'
    );
    const csf = loadCsf(source, { makeTitle }).parse();
    const [story] = csf.objects({ meta: false });
    story.set(['args', 'label'], 'Hi');
    expect(printCsf(csf).code).toBe(
      'export default { title: "foo/bar" };\r\n\r\nexport const Story = { args: { label: "Hi" } };'
    );
  });

  it('reports the line and column of a CSF error in a CRLF source', () => {
    const source = ['const title = "foo";', 'export default { title: `${title}/bar` };'].join(
      '\r\n'
    );
    expect(() => loadCsf(source, { makeTitle }).parse()).toThrow('(line 2, col 24)');
  });

  describe('basic', () => {
    it('filters out non-story exports', () => {
      const code = `
        export default { title: 'foo/bar', excludeStories: ['invalidStory'] };
        export const invalidStory = {};
        export const validStory = {};
      `;
      const parsed = loadCsf(code, { makeTitle }).parse();
      expect(Object.keys(parsed._stories)).toEqual(['validStory']);
    });

    it('filters out non-story exports', () => {
      const code = `
        export default { title: 'foo/bar', excludeStories: ['invalidStory'] };
        export const invalidStory = {};
        export const A = {}
        const B = {};
        export { B };
      `;
      const parsed = loadCsf(code, { makeTitle }).parse();
      expect(Object.keys(parsed._stories)).toEqual(['A', 'B']);
    });

    it('transforms inline default exports to constant declarations', () => {
      expect(
        transform(
          dedent`
            export default { title: 'foo/bar' };
          `,
          { transformInlineMeta: true }
        )
      ).toMatchInlineSnapshot(`
        "const _meta = { title: 'foo/bar' };
        export default _meta;"
      `);
    });

    it('exported const stories', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar' };
          const A = () => {};
          const B = (args) => {};
          export { A, B };
        `,
          true
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: A
            localName: A
            parameters:
              __id: foo-bar--a
            __stats:
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
          - id: foo-bar--b
            name: B
            localName: B
            parameters:
              __id: foo-bar--b
            __stats:
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
      `);
    });

    it('underscores', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar' };
          export const __Basic__ = () => {};
        `,
          true
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--basic
            name: Basic
            parameters:
              __isArgsStory: false
              __id: foo-bar--basic
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
      `);
    });

    it('exclude stories', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar', excludeStories: ['B', 'C'] };
          export const A = () => {};
          export const B = (args) => {};
          export const C = () => {};
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
          excludeStories:
            - B
            - C
        stories:
          - id: foo-bar--a
            name: A
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
      `);
    });

    it('include stories', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar', includeStories: ['IncludeA'] };
          export const SomeHelper = () => {};
          export const IncludeA = () => {};
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
          includeStories:
            - IncludeA
        stories:
          - id: foo-bar--include-a
            name: Include A
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
      `);
    });

    it('storyName annotation', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar' };
          export const A = () => {};
          A.storyName = 'Some story';
      `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: Some story
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
      `);
    });

    it('no title', () => {
      expect(
        parse(
          dedent`
          export default { component: 'foo' }
          export const A = () => {};
          export const B = () => {};
      `
        )
      ).toMatchInlineSnapshot(`
        meta:
          component: '''foo'''
          title: Default Title
        stories:
          - id: default-title--a
            name: A
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
          - id: default-title--b
            name: B
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
      `);
    });

    it('custom component id', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar', id: 'custom-id' };
          export const A = () => {};
          export const B = () => {};
      `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
          id: custom-id
        stories:
          - id: custom-id--a
            name: A
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
          - id: custom-id--b
            name: B
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
      `);
    });

    it('custom parameters.__id', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar', id: 'custom-meta-id' };
          export const JustCustomMetaId = {};
          export const CustomParemetersId = { parameters: { __id: 'custom-id' } };
      `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
          id: custom-meta-id
        stories:
          - id: custom-meta-id--just-custom-meta-id
            name: Just Custom Meta Id
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
          - id: custom-id
            name: Custom Paremeters Id
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
      `);
    });

    it('typescript', () => {
      expect(
        parse(
          dedent`
          import type { Meta, StoryFn } from '@storybook/react';
          type PropTypes = {};
          export default { title: 'foo/bar/baz' } as Meta<PropTypes>;
          export const A: StoryFn<PropTypes> = () => <>A</>;
          export const B: StoryFn<PropTypes> = () => <>B</>;
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar/baz
        stories:
          - id: foo-bar-baz--a
            name: A
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
          - id: foo-bar-baz--b
            name: B
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
      `);
    });

    it('typescript satisfies', () => {
      expect(
        parse(
          dedent`
          import type { Meta, StoryFn, StoryObj } from '@storybook/react';
          type PropTypes = {};
          export default { title: 'foo/bar' } satisfies Meta<PropTypes>;
          export const A = { name: 'AA' } satisfies StoryObj<PropTypes>;
          export const B = ((args) => {}) satisfies StoryFn<PropTypes>;
        `,
          true
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: AA
            parameters:
              __isArgsStory: true
              __id: foo-bar--a
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
          - id: foo-bar--b
            name: B
            parameters:
              __isArgsStory: true
              __id: foo-bar--b
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
      `);
    });

    it('typescript as', () => {
      expect(
        parse(
          dedent`
          import type { Meta, StoryFn, StoryObj } from '@storybook/react';
          type PropTypes = {};
          export default { title: 'foo/bar' } as Meta<PropTypes>;
          export const A = { name: 'AA' } as StoryObj<PropTypes>;
          export const B = ((args) => {}) as StoryFn<PropTypes>;
        `,
          true
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: AA
            parameters:
              __isArgsStory: true
              __id: foo-bar--a
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
          - id: foo-bar--b
            name: B
            parameters:
              __isArgsStory: true
              __id: foo-bar--b
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
      `);
    });

    it('typescript satisfies as', () => {
      expect(
        parse(
          dedent`
          import type { Meta, StoryFn, StoryObj } from '@storybook/react';
          type PropTypes = {};
          export default { title: 'foo/bar' } satisfies Meta<PropTypes> as Meta<PropTypes>;
          export const A = { name: 'AA' } satisfies StoryObj<PropTypes>;
          export const B = ((args) => {}) satisfies StoryFn<PropTypes>;
        `,
          true
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: AA
            parameters:
              __isArgsStory: true
              __id: foo-bar--a
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
          - id: foo-bar--b
            name: B
            parameters:
              __isArgsStory: true
              __id: foo-bar--b
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
      `);
    });

    it('typescript meta var', () => {
      expect(
        parse(
          dedent`
          import type { Meta, StoryFn } from '@storybook/react';
          type PropTypes = {};
          const meta = { title: 'foo/bar/baz' } as Meta<PropTypes>;
          export default meta;
          export const A: StoryFn<PropTypes> = () => <>A</>;
          export const B: StoryFn<PropTypes> = () => <>B</>;
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar/baz
        stories:
          - id: foo-bar-baz--a
            name: A
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
          - id: foo-bar-baz--b
            name: B
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
      `);
    });

    it('typescript satisfies meta var', () => {
      expect(
        parse(
          dedent`
          import type { Meta, StoryFn } from '@storybook/react';
          type PropTypes = {};
          const meta = { title: 'foo/bar/baz' } satisfies Meta<PropTypes>;
          export default meta;
          export const A: StoryFn<PropTypes> = () => <>A</>;
          export const B: StoryFn<PropTypes> = () => <>B</>;
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar/baz
        stories:
          - id: foo-bar-baz--a
            name: A
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
          - id: foo-bar-baz--b
            name: B
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
      `);
    });

    it('typescript satisfies as meta', () => {
      expect(
        parse(
          dedent`
          import type { Meta, StoryFn } from '@storybook/react';
          type PropTypes = {};
          const meta = { title: 'foo/bar/baz' } satisfies Meta<PropTypes> as Meta<PropTypes>;
          export default meta;
          export const A: StoryFn<PropTypes> = () => <>A</>;
          export const B: StoryFn<PropTypes> = () => <>B</>;
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar/baz
        stories:
          - id: foo-bar-baz--a
            name: A
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
          - id: foo-bar-baz--b
            name: B
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
      `);
    });

    it('typescript satisfies as stories', () => {
      expect(
        parse(
          dedent`
          import type { Meta, StoryFn, StoryObj } from '@storybook/react';
          type PropTypes = {};
          export default { title: 'foo/bar' } as Meta<PropTypes>;
          export const A = { name: 'AA' } satisfies StoryObj<PropTypes> as StoryObj<PropTypes>;
          export const B = ((args) => {}) satisfies StoryFn<PropTypes> as StoryFn<PropTypes>;
        `,
          true
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: AA
            parameters:
              __isArgsStory: true
              __id: foo-bar--a
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
          - id: foo-bar--b
            name: B
            parameters:
              __isArgsStory: true
              __id: foo-bar--b
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
      `);
    });

    it('typescript satisfies as export specifier', () => {
      expect(
        parse(
          dedent`
          import type { Meta, StoryFn } from '@storybook/react';
          type PropTypes = {};
          const meta = { title: 'foo/bar/baz' } satisfies Meta<PropTypes> as Meta<PropTypes>;
          const story1 = { name: 'Story A' };
          const story2 = { name: 'Story B' };
          export { meta as default, story1 as A, story2 as 'あ' };
        `,
          true
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar/baz
        stories:
          - id: foo-bar-baz--a
            name: Story A
            localName: story1
            parameters:
              __id: foo-bar-baz--a
            __stats:
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
          - id: foo-bar-baz--あ
            name: Story B
            localName: story2
            parameters:
              __id: foo-bar-baz--あ
            __stats:
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
      `);
    });

    it('component object', () => {
      expect(
        parse(
          dedent`
          export default { component: {} }
          export const A = () => {};
          export const B = () => {};
      `
        )
      ).toMatchInlineSnapshot(`
        meta:
          component: '{}'
          title: Default Title
        stories:
          - id: default-title--a
            name: A
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
          - id: default-title--b
            name: B
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
      `);
    });

    it('template bind', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar' };
          const Template = (args) => { };
          export const A = Template.bind({});
          A.args = { x: 1 };
        `,
          true
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: A
            parameters:
              __isArgsStory: true
              __id: foo-bar--a
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
      `);
    });

    it('meta variable', () => {
      expect(
        parse(
          dedent`
          const meta = { title: 'foo/bar' };
          export default meta;
          export const A = () => {}
        `,
          true
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: A
            parameters:
              __isArgsStory: false
              __id: foo-bar--a
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
      `);
    });

    it('docs-only story', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar' };
          export const __page = () => {};
          __page.parameters = { docsOnly: true };
        `,
          true
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--page
            name: Page
            parameters:
              __isArgsStory: false
              __id: foo-bar--page
              docsOnly: true
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
      `);
    });

    it('docs-only story with local vars', () => {
      expect(
        parse(
          dedent`
            export const TestControl = () => _jsx("p", {
              children: "Hello"
            });
            export default { title: 'foo/bar', includeStories: ["__page"] };
            export const __page = () => {};
            __page.parameters = { docsOnly: true };
          `,
          true
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
          includeStories:
            - __page
        stories:
          - id: foo-bar--page
            name: Page
            parameters:
              __isArgsStory: false
              __id: foo-bar--page
              docsOnly: true
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
      `);
    });

    it('title variable', () => {
      expect(
        parse(
          dedent`
            const title = 'foo/bar';
            export default { title };
            export const A = () => {};
            export const B = (args) => {};
        `,
          true
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: A
            parameters:
              __isArgsStory: false
              __id: foo-bar--a
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
          - id: foo-bar--b
            name: B
            parameters:
              __isArgsStory: true
              __id: foo-bar--b
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
      `);
    });

    it('re-exported stories', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar' };
          export { default as PrimaryButton } from './A';
          export { SecondaryButton } from './B';
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--primary-button
            name: Primary Button
            localName: default
            __stats:
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
          - id: foo-bar--secondary-button
            name: Secondary Button
            localName: SecondaryButton
            __stats:
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
      `);
    });

    it('names an export specifier story after its export when it has no name of its own', () => {
      const { stories } = loadCsf(
        dedent`
          export default { title: 'foo/bar' };
          const Primary = { name: 'Local' };
          const emptyName = { name: '' };
          export { Primary as Local, emptyName as EmptyName };
          export { Primary as RemoteStory } from './other.stories';
        `,
        { makeTitle }
      ).parse();

      expect(stories.map(({ name }) => name)).toEqual(['Local', 'Empty Name', 'Remote Story']);
    });

    it('named exports order', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar' };
          export const A = () => {};
          export const B = (args) => {};
          export const __namedExportsOrder = ['B', 'A'];
        `,
          true
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--b
            name: B
            parameters:
              __isArgsStory: true
              __id: foo-bar--b
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
          - id: foo-bar--a
            name: A
            parameters:
              __isArgsStory: false
              __id: foo-bar--a
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
      `);
    });

    it('as default export', () => {
      expect(
        parse(
          dedent`
          const meta = { title: 'foo/bar' };
          export const A = () => {};
          export {
            meta as default,
            A
          };
        `,
          true
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: A
            localName: A
            parameters:
              __id: foo-bar--a
            __stats:
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
      `);
    });

    it('support for parameter decorators', () => {
      expect(
        parse(dedent`
        import { Component, Input, Output, EventEmitter, Inject, HostBinding } from '@angular/core';
        import { CHIP_COLOR } from './chip-color.token';

        @Component({
          selector: 'storybook-chip',
        })
        export class ChipComponent {
          // The error occurs on the Inject decorator used on a parameter
          constructor(@Inject(CHIP_COLOR) chipColor: string) {
            this.backgroundColor = chipColor;
          }
        }

        export default {
          title: 'Chip',
        }
      `)
      ).toMatchInlineSnapshot(`
        meta:
          title: Chip
        stories: []
      `);
    });
  });

  describe('error handling', () => {
    it('no meta', () => {
      expect(() =>
        parse(
          dedent`
          export const A = () => {};
          export const B = () => {};
      `
        )
      ).toThrow('CSF: missing default export');
    });

    it('reports unresolved factory meta through mutation diagnostics', () => {
      const source = dedent`
        import preview from './preview';
        import config from './config';
        const meta = preview.meta(config);
        export const Basic = meta.story({});
      `;
      const csf = loadCsf(source, { makeTitle }).parse();

      expect(csf.stories).toHaveLength(1);
      expect(csf.objects({ meta: true, stories: false })).toEqual([]);
      expect(csf.mutationDiagnostics).toContainEqual(
        expect.objectContaining({ code: 'unsupported-initializer', target: { kind: 'meta' } })
      );
      expect(formatCsf(csf)).toBe(source);
    });

    it('does not read the meta of a destructured factory meta configuration', () => {
      const source = dedent`
        import preview from './preview';
        const { config } = { config: { title: 'Inner' }, title: 'Outer' };
        const meta = preview.meta(config);
        export const Basic = meta.story({});
      `;
      const csf = loadCsf(source, { makeTitle }).parse();

      expect(csf.meta.title).toBe('Default Title');
    });

    it('bad meta', () => {
      expect(() =>
        parse(
          dedent`
          const foo = bar();
          export default foo;
          export const A = () => {};
          export const B = () => {};
      `
        )
      ).toThrow('CSF: default export must be an object');
    });

    it('no metadata', () => {
      expect(
        parse(
          dedent`
          export default { foo: '5' };
          export const A = () => {};
          export const B = () => {};
      `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: Default Title
        stories:
          - id: default-title--a
            name: A
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
          - id: default-title--b
            name: B
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
      `);
    });

    it.each(['export { Missing };', 'export { type Missing };', 'export type { Missing };'])(
      'rejects %s of a name the file never declares',
      (exported) => {
        expect(() =>
          loadCsf(`export default {};\n${exported}`, {
            makeTitle,
            fileName: 'foo/bar.stories.ts',
          }).parse()
        ).toThrow(/^Export 'Missing' is not defined \(2:\d+\) in foo\/bar\.stories\.ts$/);
      }
    );

    it('rejects an export of `global`, which `declare global` does not declare', () => {
      expect(() =>
        loadCsf('export default {};\ndeclare global {}\nexport { global };', {
          makeTitle,
          fileName: 'foo/bar.stories.ts',
        }).parse()
      ).toThrow("Export 'global' is not defined");
    });

    it.each([
      'type X = {};\nexport { X };',
      'type X = {};\nexport { type X };',
      'interface X {}\nexport { X };',
      'enum X {}\nexport { X };',
      'namespace X {}\nexport { X };',
      'namespace X.Y {}\nexport { X };',
      'declare function X(): void;\nexport { X };',
      "import type { X } from './x';\nexport { X };",
      "export { X } from './x';",
    ])('accepts the export in %s', (declaration) => {
      expect(() =>
        loadCsf(`export default {};\n${declaration}`, {
          makeTitle,
          fileName: 'foo/bar.stories.ts',
        }).parse()
      ).not.toThrow();
    });

    it('dynamic titles', () => {
      expect(() =>
        parse(
          dedent`
            export default { title: 'foo' + 'bar' };
            export const A = () => {};
        `,
          true
        )
      ).toThrow('CSF: unexpected dynamic title');
    });

    it('storiesOf calls', () => {
      expect(() =>
        parse(
          dedent`
            import { storiesOf } from '@storybook/react';
            export default { title: 'foo/bar' };
            export const A = () => {};
            storiesOf('foo').add('bar', () => <baz />);
        `,
          true
        )
      ).toThrow('Unexpected `storiesOf` usage:');
    });

    it('function exports', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar' };
          export function A() {}
          export function B() {}
      `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: A
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
          - id: foo-bar--b
            name: B
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: true
              mount: false
              moduleMock: false
      `);
    });
  });

  // NOTE: this does not have a public API, but we can still test it
  describe('indexed annotations', () => {
    it('meta annotations', () => {
      const input = dedent`
        export default { title: 'foo/bar', x: 1, y: 2 };
      `;
      const csf = loadCsf(input, { makeTitle }).parse();
      expect(Object.keys(csf._metaAnnotations)).toEqual(['title', 'x', 'y']);
    });

    it('story annotations', () => {
      const input = dedent`
        export default { title: 'foo/bar' };
        export const A = () => {};
        A.x = 1;
        A.y = 2;
        export const B = () => {};
        B.z = 3;
    `;
      const csf = loadCsf(input, { makeTitle }).parse();
      expect(Object.keys(csf._storyAnnotations.A)).toEqual(['x', 'y']);
      expect(Object.keys(csf._storyAnnotations.B)).toEqual(['z']);
    });
  });

  describe('CSF3', () => {
    it('Object export with no-args render', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar' };
          export const A = {
            render: () => {}
          }
        `,
          true
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: A
            parameters:
              __isArgsStory: false
              __id: foo-bar--a
            __stats:
              factory: false
              play: false
              render: true
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
      `);
    });

    it('Object export with args render', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar' };
          export const A = {
            render: (args) => {}
          }
        `,
          true
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: A
            parameters:
              __isArgsStory: true
              __id: foo-bar--a
            __stats:
              factory: false
              play: false
              render: true
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
      `);
    });

    it('Object export with args render method', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar' };
          export const A = {
            render(args) {}
          }
        `,
          true
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: A
            parameters:
              __isArgsStory: true
              __id: foo-bar--a
            __stats:
              factory: false
              play: false
              render: true
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
      `);
    });

    it('Object export with default render', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar' };
          export const A = {}
        `,
          true
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: A
            parameters:
              __isArgsStory: true
              __id: foo-bar--a
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
      `);
    });

    it('Object export with name', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar' };
          export const A = {
            name: 'Apple'
          }
        `,
          true
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: Apple
            parameters:
              __isArgsStory: true
              __id: foo-bar--a
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
      `);
    });

    it('Object export with storyName', () => {
      const consoleWarnMock = vi.spyOn(logger, 'warn').mockImplementation(() => {});

      parse(
        dedent`
        export default { title: 'foo/bar' };
        export const A = {
          storyName: 'Apple'
        }
      `,
        true
      );

      expect(consoleWarnMock).toHaveBeenCalledWith(
        'Unexpected usage of "storyName" in "A". Please use "name" instead.'
      );
      consoleWarnMock.mockRestore();
    });
  });

  describe('import handling', () => {
    it('imports', () => {
      const input = dedent`
        import Button from './Button';
        import { Check } from './Check';
        export default { title: 'foo/bar', x: 1, y: 2 };
      `;
      const csf = loadCsf(input, { makeTitle }).parse();
      expect(csf.imports).toMatchInlineSnapshot(`
        - ./Button
        - ./Check
      `);
    });
    it.skip('dynamic imports', () => {
      const input = dedent`
        const Button = await import('./Button');
        export default { title: 'foo/bar', x: 1, y: 2 };
      `;
      const csf = loadCsf(input, { makeTitle }).parse();
      expect(csf.imports).toMatchInlineSnapshot();
    });
    it.skip('requires', () => {
      const input = dedent`
        const Button = require('./Button');
        export default { title: 'foo/bar', x: 1, y: 2 };
      `;
      const csf = loadCsf(input, { makeTitle }).parse();
      expect(csf.imports).toMatchInlineSnapshot();
    });
  });

  describe('setImport and removeImport', () => {
    const load = (code: string) => loadCsf(code, { makeTitle }).parse();

    it('merges named imports into the value import of the module and keeps import type apart', () => {
      const csf = load(dedent`
        import type { Meta } from '@storybook/react';
        import type { Mock } from 'storybook/test';
        import { expect } from 'storybook/test';
        import { Button } from './Button';

        export default { component: Button } satisfies Meta;
        export const Primary = {};
      `);

      expect(csf.setImport(['expect', 'userEvent', 'fn as mockFn'], 'storybook/test')).toEqual({
        ok: true,
        changed: true,
      });
      expect(csf.setImport(['userEvent'], 'storybook/test')).toEqual({ ok: true, changed: false });
      expect(csf.changed).toBe(true);
      expect(printCsf(csf).code).toBe(dedent`
        import type { Meta } from '@storybook/react';
        import type { Mock } from 'storybook/test';
        import { expect, userEvent, fn as mockFn } from 'storybook/test';
        import { Button } from './Button';

        export default { component: Button } satisfies Meta;
        export const Primary = {};
      `);
    });

    it('adds an import after the others with the quotes and semicolons of the file', () => {
      const csf = load(dedent`
        import { Button } from "./Button"

        export default { component: Button }
        export const Primary = {}
      `);

      csf.setImport(['expect'], 'storybook/test');

      expect(printCsf(csf).code).toBe(dedent`
        import { Button } from "./Button"
        import { expect } from "storybook/test"

        export default { component: Button }
        export const Primary = {}
      `);
    });

    it('removes every import of a name, but only the matching import of an alias', () => {
      const csf = load(dedent`
        import { expect, fn } from 'storybook/test';
        import { fn as spy, userEvent } from 'storybook/test';
        import { userEvent as user } from 'storybook/test';

        export default { title: 'A' };
        export const Primary = {};
      `);

      expect(csf.removeImport(['fn', 'userEvent as user'], 'storybook/test')).toEqual({
        ok: true,
        changed: true,
      });
      expect(csf.removeImport(['fn'], 'storybook/test')).toEqual({ ok: true, changed: false });
      expect(printCsf(csf).code).toBe(dedent`
        import { expect } from 'storybook/test';
        import { userEvent } from 'storybook/test';

        export default { title: 'A' };
        export const Primary = {};
      `);
    });

    it('refuses a removal that leaves a file the CSF indexer rejects', () => {
      const source = dedent`
        import { Primary } from './Shared.stories';

        export default { title: 'A' };
        export { Primary };
      `;
      const csf = load(source);

      const result = csf.removeImport(['Primary'], './Shared.stories');

      expect(result).toEqual({
        ok: false,
        changed: false,
        diagnostic: {
          code: 'invalid-csf',
          target: { kind: 'file' },
          path: [],
          message: expect.stringContaining("Export 'Primary' is not defined"),
        },
      });
      expect(csf.mutationDiagnostics).toEqual([result.ok ? undefined : result.diagnostic]);
      expect(printCsf(csf).code).toBe(source);
      expect(csf.changed).toBe(false);
      expect(csf.stories.map(({ name }) => name)).toEqual(['Primary']);
    });

    it('rolls back with the transaction it runs in', () => {
      const source = dedent`
        export default { title: 'A' };
        export const Primary = { args: { label: 'Hi', text: 'Hi' } };
      `;
      const csf = load(source);
      const [story] = csf.objects({ meta: false });

      const kept = csf.transaction(() => {
        csf.setImport(['fn'], 'storybook/test');
        story.set(['args', 'onClick'], parseExpression('fn()'));
        story.rename(['args', 'label'], 'text');
      });

      expect(kept).toBe(false);
      expect(printCsf(csf).code).toBe(source);
      expect(csf.changed).toBe(false);
    });

    it('rolls back the transaction it is refused in', () => {
      const source = dedent`
        import { fn } from 'storybook/test';
        import { Primary } from './Shared.stories';

        export default { title: 'A' };
        export { Primary };
      `;
      const csf = load(source);

      const kept = csf.transaction(() => {
        csf.removeImport(['fn'], 'storybook/test');
        csf.removeImport(['Primary'], './Shared.stories');
      });

      expect(kept).toBe(false);
      expect(printCsf(csf).code).toBe(source);
      expect(csf.changed).toBe(false);
    });

    it('throws for a name that is not an identifier, leaving the file as it was', () => {
      const source = "export default { title: 'A' };\nexport const Primary = {};";
      const csf = load(source);

      expect(() => csf.setImport(['a-b'], 'x')).toThrow('import name');
      expect(printCsf(csf).code).toBe(source);
    });
  });

  describe('tags', () => {
    it.each([
      { metaTags: [], storyTags: [], expected: false },
      { metaTags: Object.values(Tag), storyTags: [], expected: false },
      { metaTags: [], storyTags: Object.values(Tag), expected: false },
      { metaTags: [], storyTags: Object.values(Tag).map((tag) => `!${tag}`), expected: false },
      { metaTags: Object.values(Tag).map((tag) => `!${tag}`), storyTags: [], expected: false },
      { metaTags: ['design-system'], storyTags: [], expected: true },
      { metaTags: [], storyTags: ['autodocs', 'design-system'], expected: true },
      { metaTags: ['design-system'], storyTags: ['!design-system'], expected: true },
      { metaTags: [], storyTags: ['!design-system'], expected: true },
      { metaTags: ['!design-system'], storyTags: [], expected: true },
      { metaTags: [], storyTags: ['', '  ', '!', '!  '], expected: false },
    ])('records user tag usage for $metaTags / $storyTags', ({ metaTags, storyTags, expected }) => {
      const { stories } = loadCsf(
        `export default { tags: ${JSON.stringify(metaTags)} };
         export const A = { tags: ${JSON.stringify(storyTags)} };`,
        { makeTitle }
      ).parse();

      expect(stories[0].__stats.userTags).toBe(expected);
      expect(stories[0].__stats.tags).toBe(true);
    });

    it('records user tags inherited by factory stories', () => {
      const { stories } = loadCsf(
        dedent`
          import { config } from '#.storybook/preview';
          const meta = config.meta({});
          const Base = meta.story({ tags: ['design-system'] });
          export const A = Base.extend({});
          export const B = Base.extend({ tags: ['!design-system'] });
        `,
        { makeTitle }
      ).parse();

      expect(stories.map((story) => story.__stats.userTags)).toEqual([true, true]);
    });

    it('csf2', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar', tags: ['X'] };
          export const A = () => {};
          A.tags = ['Y'];
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
          tags:
            - X
        stories:
          - id: foo-bar--a
            name: A
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: true
              userTags: true
              storyFn: true
              mount: false
              moduleMock: false
            tags:
              - 'Y'
      `);
    });

    it('csf3', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar', tags: ['X'] };
          export const A = {
            render: () => {},
            tags: ['Y'],
          };
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
          tags:
            - X
        stories:
          - id: foo-bar--a
            name: A
            __stats:
              factory: false
              play: false
              render: true
              loaders: false
              beforeEach: false
              globals: false
              tags: true
              userTags: true
              storyFn: false
              mount: false
              moduleMock: false
            tags:
              - 'Y'
      `);
    });

    it('csf3 as renamed export', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar', tags: ['X'] };

          const localName = {
            render: () => {},
            tags: ['Y']
          };
          export {
            localName as exportedName,
          };
        `,
          true
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
          tags:
            - X
        stories:
          - id: foo-bar--exported-name
            name: Exported Name
            localName: localName
            parameters:
              __id: foo-bar--exported-name
            __stats:
              play: false
              render: true
              loaders: false
              beforeEach: false
              globals: false
              tags: true
              userTags: true
              storyFn: false
              mount: false
              moduleMock: false
            tags:
              - 'Y'
      `);
    });

    it('variables', () => {
      expect(
        parse(
          dedent`
          const x = ['X'];
          const y = ['Y'];
          export default { title: 'foo/bar', tags: x };
          export const A = {
            render: () => {},
            tags: y,
          };
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
          tags:
            - X
        stories:
          - id: foo-bar--a
            name: A
            __stats:
              factory: false
              play: false
              render: true
              loaders: false
              beforeEach: false
              globals: false
              tags: true
              userTags: true
              storyFn: false
              mount: false
              moduleMock: false
            tags:
              - 'Y'
      `);
    });

    it('array error', () => {
      expect(() =>
        parse(
          dedent`
            export default { title: 'foo/bar', tags: 'X' };
            export const A = {
              render: () => {},
            };
          `
        )
      ).toThrow('CSF: Expected tags array');
    });

    it('array element handling', () => {
      expect(() =>
        parse(
          dedent`
            export default { title: 'foo/bar', tags: [10] };
            export const A = {
              render: () => {},
            };
          `
        )
      ).toThrow('CSF: Expected tag to be string literal');
    });
  });

  describe('object spreads', () => {
    const indexInputs = (code: string) =>
      loadCsf(code, { makeTitle, fileName: 'Button.stories.ts' }).parse().indexInputs;

    const tagsByStory = (code: string) =>
      Object.fromEntries(indexInputs(code).map(({ exportName, tags }) => [exportName, tags]));

    let warn: MockInstance<typeof once.warn>;
    beforeEach(() => {
      warn = vi.spyOn(once, 'warn').mockImplementation(() => {});
    });
    afterEach(() => {
      warn.mockRestore();
    });

    it('indexes local, nested and sibling spreads like the same annotations written inline', () => {
      const spread = indexInputs(dedent`
        import { Button } from './Button';
        const base = { component: Button, tags: ['base'] } satisfies Meta;
        const sharedMeta = { ...base, title: 'Components/Button', includeStories: ['A', 'B', 'C', 'D'] };
        const presets = { critical: { tags: ['critical'], name: 'Critical' } } as const;
        const { critical } = presets;
        export default { ...sharedMeta } satisfies Meta;
        export const A = { ...presets.critical, play() {} };
        export const B = { ...A, name: 'Second' };
        export const C = { ...{ ...critical } } as Story;
        const Local = { ...critical };
        export { Local as D };
        export const Helper = {};
      `);
      const inline = indexInputs(dedent`
        import { Button } from './Button';
        export default {
          component: Button,
          tags: ['base'],
          title: 'Components/Button',
          includeStories: ['A', 'B', 'C', 'D'],
        };
        export const A = { tags: ['critical'], name: 'Critical', play() {} };
        export const B = { tags: ['critical'], name: 'Second', play() {} };
        export const C = { tags: ['critical'], name: 'Critical' };
        const Local = { tags: ['critical'], name: 'Critical' };
        export { Local as D };
        export const Helper = {};
      `);

      expect(spread).toEqual(inline);
      expect(spread.map(({ __id, name, tags }) => [__id, name, tags])).toEqual([
        ['components-button--a', 'Critical', ['base', 'critical', 'play-fn']],
        ['components-button--b', 'Second', ['base', 'critical', 'play-fn']],
        ['components-button--c', 'Critical', ['base', 'critical']],
        ['components-button--d', 'Critical', ['base', 'critical']],
      ]);
      expect(warn).not.toHaveBeenCalled();
    });

    it('takes the component id and excludeStories of the meta from a spread', () => {
      const inputs = indexInputs(dedent`
        const sharedMeta = { id: 'button', excludeStories: /^Helper/ };
        export default { ...sharedMeta, title: 'Components/Button' };
        export const Primary = {};
        export const HelperData = {};
      `);

      expect(inputs.map(({ __id, metaId, title }) => [__id, metaId, title])).toEqual([
        ['button--primary', 'button', 'Components/Button'],
      ]);
    });

    it('applies the last write of an annotation', () => {
      expect(
        tagsByStory(dedent`
          const shared = { tags: ['shared'] };
          const other = { tags: ['other'] };
          export default { title: 'Button' };
          export const OwnLast = { ...shared, tags: ['own'] };
          export const SpreadLast = { tags: ['own'], ...shared };
          export const TwoSpreads = { ...shared, ...other };
        `)
      ).toEqual({ OwnLast: ['own'], SpreadLast: ['shared'], TwoSpreads: ['other'] });
    });

    it('reads an object as it is when the spread copies it', () => {
      expect(
        tagsByStory(dedent`
          const shared = { tags: ['declared'] };
          export default { title: 'Button' };
          export const Before = { ...shared };
          shared.tags = ['assigned'];
          export const After = { ...shared };
        `)
      ).toEqual({ Before: ['declared'], After: ['assigned'] });
    });

    it('stops at objects that spread each other', () => {
      expect(
        tagsByStory(dedent`
          const first = { ...second, tags: ['first'] };
          const second = { ...first };
          export default { title: 'Button' };
          export const Cyclic = { ...second };
          export const Self = { ...Self, tags: ['self'] };
        `)
      ).toEqual({ Cyclic: ['first'], Self: ['self'] });
    });

    it('keeps the tags it can read next to a spread it cannot', () => {
      expect(
        tagsByStory(dedent`
          import { imported } from './shared';
          const partial = { ...imported, tags: ['critical'] };
          const presets = { ...imported, critical: { tags: ['critical'] } };
          const { critical } = presets;
          export default { title: 'Button' };
          export const After = { ...imported, tags: ['critical'] };
          export const Before = { tags: ['critical'], ...imported };
          export const Nested = { ...partial };
          export const Member = { ...presets.critical };
          export const Destructured = { ...critical };
          export const Call = { ...partial, ...createStory() };
          export const Unknown = { ...(isCI && partial) };
        `)
      ).toEqual({
        After: ['critical'],
        Before: ['critical'],
        Nested: ['critical'],
        Member: ['critical'],
        Destructured: ['critical'],
        Call: ['critical'],
        Unknown: [],
      });
    });

    it('keeps the last value it can read when a spread sets one it cannot', () => {
      const inputs = indexInputs(dedent`
        import { commonTags, prefix, stories } from './shared';
        const sharedMeta = { title: prefix + '/Button', id: prefix, includeStories: stories };
        const shared = { tags: [...commonTags, 'critical'], name: prefix };
        export default { title: 'Button', id: 'button', includeStories: /^Own/, ...sharedMeta };
        export const Own = { tags: ['own'], name: 'Own name', ...shared };
        export const OwnUnset = { ...shared };
        export const Helper = {};
      `);

      expect(inputs.map(({ __id, title, name, tags }) => [__id, title, name, tags])).toEqual([
        ['button--own', 'Button', 'Own name', ['own']],
        ['button--own-unset', 'Button', 'Own Unset', []],
      ]);
    });

    it('reads the spreads of CSF factories, parent stories and test options', () => {
      const inputs = indexInputs(dedent`
        import preview from '#.storybook/preview';
        const shared = { tags: ['shared'], play: async () => {} };
        const own = ['own'];
        const meta = preview.meta({ ...{ title: 'Components/Button', tags: ['meta'] } });
        const Base = meta.story({ ...shared });
        export const Primary = meta.story({ ...shared });
        export const Extended = Base.extend({ tags: own });
        export const Input = meta.story({ ...Extended.input });
        Input.test('renders', { ...shared }, () => {});
      `);

      expect(inputs.map(({ __id, tags }) => [__id, tags])).toEqual([
        ['components-button--primary', ['meta', 'shared', 'play-fn']],
        ['components-button--extended', ['meta', 'shared', 'own', 'play-fn']],
        ['components-button--input', ['meta', 'shared', 'own', 'play-fn']],
        [
          'components-button--input:renders',
          ['meta', 'shared', 'own', 'play-fn', '!autodocs', 'shared', 'test-fn'],
        ],
      ]);
      expect(warn).not.toHaveBeenCalled();
    });

    it('warns about the fields that a spread may hide from the index', () => {
      indexInputs(dedent`
        import { imported, commonTags } from './shared';
        const dynamic = { tags: [...commonTags] };
        const changed = { tags: ['critical'] };
        changed.tags[0] = 'smoke';
        export default { excludeStories: ['Helper'], ...imported };
        export const Before = { tags: ['critical'], ...imported };
        export const After = { ...imported, tags: ['critical'] };
        export const Dynamic = { ...dynamic };
        export const Changed = { ...changed };
        export const Assigned = { ...imported };
        Assigned.tags = ['critical'];
        export const Helper = { ...imported };
      `);

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toMatchInlineSnapshot(
        `"CSF: The index can't read what a spread sets in Button.stories.ts: default export (title, excludeStories, tags), Before (tags), Dynamic (tags), Changed (tags). Write these as literals after the spread to index them."`
      );
    });

    it('warns about the tags that an extended story may have besides the ones it can read', () => {
      const inputs = indexInputs(dedent`
        import preview from '#.storybook/preview';
        import { imported, importedTags } from './shared';
        const meta = preview.meta({ title: 'Button' });
        const Own = meta.story({ tags: ['own'] });
        const Opaque = meta.story({ ...imported });
        const Unreadable = meta.story({ tags: importedTags });
        const FromOpaque = Opaque.extend({ tags: ['child'] });
        const WithOpaque = Own.extend({ ...imported });
        const FromUnreadable = Unreadable.extend({ tags: ['child'] });
        const Certain = Own.extend({ ...imported, tags: ['child'] });
        export const A = meta.story({ ...FromOpaque.input });
        export const B = meta.story({ ...WithOpaque.input });
        export const C = meta.story({ ...FromUnreadable.input });
        export const D = meta.story({ ...Certain.input });
      `);

      expect(Object.fromEntries(inputs.map(({ name, tags }) => [name, tags]))).toEqual({
        A: ['child'],
        B: ['own'],
        C: ['child'],
        D: ['own', 'child'],
      });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain('Button.stories.ts: A (tags), B (tags), C (tags).');
    });

    it('does not warn about tags when the part it cannot read is another annotation', () => {
      expect(
        tagsByStory(dedent`
          const accessor = { get args() { return {}; } };
          const nested = { args: {}, tags: ['nested'] };
          nested.args.label = 'Save';
          const dynamic = {};
          dynamic[key] = ['any'];
          dynamic.tags = ['last'];
          export default { title: 'Button' };
          export const Accessor = { tags: ['own'], ...accessor };
          export const Nested = { ...nested };
          export const Dynamic = { ...dynamic };
        `)
      ).toEqual({ Accessor: ['own'], Nested: ['nested'], Dynamic: ['last'] });
      expect(warn).not.toHaveBeenCalled();
    });

    it('warns about the options of a test only when its story is indexed', () => {
      indexInputs(dedent`
        import preview from '#.storybook/preview';
        import { imported } from './shared';
        const meta = preview.meta({ title: 'Button', excludeStories: ['Helper'] });
        export const Primary = meta.story({});
        Primary.test('renders', { ...imported }, () => {});
        export const Helper = meta.story({});
        Helper.test('renders', { ...imported }, () => {});
      `);

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toMatchInlineSnapshot(
        `"CSF: The index can't read what a spread sets in Button.stories.ts: Primary test 'renders' (tags). Write these as literals after the spread to index them."`
      );
    });
  });

  describe('play functions', () => {
    it('story csf2', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar', tags: ['X'] };
          export const A = () => {};
          A.play = () => {};
          A.tags = ['Y'];
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
          tags:
            - X
        stories:
          - id: foo-bar--a
            name: A
            __stats:
              factory: false
              play: true
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: true
              userTags: true
              storyFn: true
              mount: false
              moduleMock: false
            tags:
              - 'Y'
              - play-fn
      `);
    });

    it('story csf3', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar', tags: ['X'] };
          export const A = {
            render: () => {},
            play: () => {},
            tags: ['Y'],
          };
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
          tags:
            - X
        stories:
          - id: foo-bar--a
            name: A
            __stats:
              factory: false
              play: true
              render: true
              loaders: false
              beforeEach: false
              globals: false
              tags: true
              userTags: true
              storyFn: false
              mount: false
              moduleMock: false
            tags:
              - 'Y'
              - play-fn
      `);
    });

    it('play method', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar' };
          export const A = {
            play({ context }) {},
          };
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: A
            __stats:
              factory: false
              play: true
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
            tags:
              - play-fn
      `);
    });

    it('meta play method', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar', play({ context }) {} };
          export const A = {};`
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
          tags:
            - play-fn
        stories:
          - id: foo-bar--a
            name: A
            __stats:
              factory: false
              play: true
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
      `);
    });

    it('mount', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar' };
          export const A = {
            play: ({ mount }) => {},
          };
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: A
            __stats:
              factory: false
              play: true
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: true
              moduleMock: false
            tags:
              - play-fn
      `);
    });

    it('mount renamed', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar' };
          export const A = {
            play: ({ mount: mountRenamed, context }) => {},
          };
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: A
            __stats:
              factory: false
              play: true
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: true
              moduleMock: false
            tags:
              - play-fn
      `);
    });

    it('mount in method', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar' };
          export const A = {
            play({ mount, context }) {},
          };
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: A
            __stats:
              factory: false
              play: true
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: true
              moduleMock: false
            tags:
              - play-fn
      `);
    });

    it('mount meta', () => {
      expect(
        parse(
          dedent`
          export default {
            title: 'foo/bar',
            play: ({ context, mount: mountRenamed }) => {},
          };
          export const A = {};
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
          tags:
            - play-fn
        stories:
          - id: foo-bar--a
            name: A
            __stats:
              factory: false
              play: true
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: true
              moduleMock: false
      `);
    });

    it('meta csf2', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar', play: () => {}, tags: ['X'] };
          export const A = {
            render: () => {},
            loaders: [],
            tags: ['Y'],
          };
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
          tags:
            - X
            - play-fn
        stories:
          - id: foo-bar--a
            name: A
            __stats:
              factory: false
              play: true
              render: true
              loaders: true
              beforeEach: false
              globals: false
              tags: true
              userTags: true
              storyFn: false
              mount: false
              moduleMock: false
            tags:
              - 'Y'
      `);
    });

    it('meta csf3', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar', play: () => {}, tags: ['X'] };
          export const A = () => {};
          A.tags = ['Y'];
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
          tags:
            - X
            - play-fn
        stories:
          - id: foo-bar--a
            name: A
            __stats:
              factory: false
              play: true
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: true
              userTags: true
              storyFn: true
              mount: false
              moduleMock: false
            tags:
              - 'Y'
      `);
    });
  });

  describe('index inputs', () => {
    it('generates index inputs', () => {
      const { indexInputs } = loadCsf(
        dedent`
      export default {
        id: 'component-id',
        title: 'custom foo title',
        tags: ['component-tag']
      };

      export const A = {
        play: () => {},
        tags: ['story-tag'],
      };

      export const B = {
        play: () => {},
        tags: ['story-tag'],
      };
    `,
        { makeTitle, fileName: 'foo/bar.stories.js' }
      ).parse();

      expect(indexInputs).toMatchInlineSnapshot(`
        - exportName: A
          title: custom foo title
          metaId: component-id
          tags:
            - component-tag
            - story-tag
            - play-fn
          metaTags:
            - component-tag
          __id: component-id--a
          __stats:
            factory: false
            play: true
            render: false
            loaders: false
            beforeEach: false
            globals: false
            tags: true
            userTags: true
            storyFn: false
            mount: false
            moduleMock: false
          type: story
          subtype: story
          name: A
        - exportName: B
          title: custom foo title
          metaId: component-id
          tags:
            - component-tag
            - story-tag
            - play-fn
          metaTags:
            - component-tag
          __id: component-id--b
          __stats:
            factory: false
            play: true
            render: false
            loaders: false
            beforeEach: false
            globals: false
            tags: true
            userTags: true
            storyFn: false
            mount: false
            moduleMock: false
          type: story
          subtype: story
          name: B
      `);
    });

    it('supports custom parameters.__id', () => {
      const { indexInputs } = loadCsf(
        dedent`
      export default {
        id: 'component-id',
        title: 'custom foo title',
        tags: ['component-tag']
      };

      export const A = {
        parameters: { __id: 'custom-story-id' }
      };
    `,
        { makeTitle, fileName: 'foo/bar.stories.js' }
      ).parse();

      expect(indexInputs).toMatchInlineSnapshot(`
        - exportName: A
          title: custom foo title
          metaId: component-id
          tags:
            - component-tag
          metaTags:
            - component-tag
          __id: custom-story-id
          __stats:
            factory: false
            play: false
            render: false
            loaders: false
            beforeEach: false
            globals: false
            tags: true
            userTags: true
            storyFn: false
            mount: false
            moduleMock: false
          type: story
          subtype: story
          name: A
      `);
    });

    it('removes duplicate tags', () => {
      const { indexInputs } = loadCsf(
        dedent`
      export default {
        title: 'custom foo title',
        tags: ['component-tag', 'component-tag-dup', 'component-tag-dup', 'inherit-tag-dup']
      };

      export const A = {
        tags: ['story-tag', 'story-tag-dup', 'story-tag-dup', 'inherit-tag-dup']
      };
    `,
        { makeTitle, fileName: 'foo/bar.stories.js' }
      ).parse();

      expect(indexInputs).toMatchInlineSnapshot(`
        - exportName: A
          title: custom foo title
          tags:
            - component-tag
            - component-tag-dup
            - component-tag-dup
            - inherit-tag-dup
            - story-tag
            - story-tag-dup
            - story-tag-dup
            - inherit-tag-dup
          metaTags:
            - component-tag
            - component-tag-dup
            - component-tag-dup
            - inherit-tag-dup
          __id: custom-foo-title--a
          __stats:
            factory: false
            play: false
            render: false
            loaders: false
            beforeEach: false
            globals: false
            tags: true
            userTags: true
            storyFn: false
            mount: false
            moduleMock: false
          type: story
          subtype: story
          name: A
      `);
    });

    it('throws if getting indexInputs without filename option', () => {
      const csf = loadCsf(
        dedent`
      export default {
        title: 'custom foo title',
        tags: ['component-tag', 'component-tag-dup', 'component-tag-dup', 'inherit-tag-dup']
      };

      export const A = {
        tags: ['story-tag', 'story-tag-dup', 'story-tag-dup', 'inherit-tag-dup']
      };
    `,
        { makeTitle }
      ).parse();

      expect(() => csf.indexInputs).toThrowErrorMatchingInlineSnapshot(`
        [Error: Cannot automatically create index inputs with CsfFile.indexInputs because the CsfFile instance was created without a the fileName option.
        Either add the fileName option when creating the CsfFile instance, or create the index inputs manually.]
      `);
    });
  });

  describe('component paths', () => {
    it('no component', () => {
      const { indexInputs } = loadCsf(
        dedent`
          import { Component } from '../src/Component.js';
          export default {
            title: 'custom foo title',
          };

          export const A = {
            render: () => {},
          };
        `,
        { makeTitle, fileName: 'foo/bar.stories.js' }
      ).parse();

      expect(indexInputs).toMatchInlineSnapshot(`
        - exportName: A
          title: custom foo title
          tags: []
          metaTags: []
          __id: custom-foo-title--a
          __stats:
            factory: false
            play: false
            render: true
            loaders: false
            beforeEach: false
            globals: false
            tags: false
            userTags: false
            storyFn: false
            mount: false
            moduleMock: false
          type: story
          subtype: story
          name: A
      `);
    });

    it('local component', () => {
      const { indexInputs } = loadCsf(
        dedent`
          const Component = (props) => <div>hello</div>;

          export default {
            title: 'custom foo title',
            component: Component,
          };

          export const A = {
            render: () => {},
          };
        `,
        { makeTitle, fileName: 'foo/bar.stories.js' }
      ).parse();

      expect(indexInputs).toMatchInlineSnapshot(`
        - exportName: A
          title: custom foo title
          tags: []
          metaTags: []
          __id: custom-foo-title--a
          __stats:
            factory: false
            play: false
            render: true
            loaders: false
            beforeEach: false
            globals: false
            tags: false
            userTags: false
            storyFn: false
            mount: false
            moduleMock: false
          type: story
          subtype: story
          name: A
      `);
    });

    it('imported component from file', () => {
      const { indexInputs } = loadCsf(
        dedent`
          import { Component } from '../src/Component.js';
          export default {
            title: 'custom foo title',
            component: Component,
          };

          export const A = {
            render: () => {},
          };
        `,
        { makeTitle, fileName: 'foo/bar.stories.js' }
      ).parse();

      expect(indexInputs).toMatchInlineSnapshot(`
        - rawComponentPath: ../src/Component.js
          exportName: A
          title: custom foo title
          tags: []
          metaTags: []
          __id: custom-foo-title--a
          __stats:
            factory: false
            play: false
            render: true
            loaders: false
            beforeEach: false
            globals: false
            tags: false
            userTags: false
            storyFn: false
            mount: false
            moduleMock: false
          type: story
          subtype: story
          name: A
      `);
    });

    it('imported component from library', () => {
      const { indexInputs } = loadCsf(
        dedent`
          import { Component } from 'some-library';
          export default {
            title: 'custom foo title',
            component: Component,
          };

          export const A = {
            render: () => {},
          };
        `,
        { makeTitle, fileName: 'foo/bar.stories.js' }
      ).parse();

      expect(indexInputs).toMatchInlineSnapshot(`
        - rawComponentPath: some-library
          exportName: A
          title: custom foo title
          tags: []
          metaTags: []
          __id: custom-foo-title--a
          __stats:
            factory: false
            play: false
            render: true
            loaders: false
            beforeEach: false
            globals: false
            tags: false
            userTags: false
            storyFn: false
            mount: false
            moduleMock: false
          type: story
          subtype: story
          name: A
      `);
    });
  });

  describe('component import', () => {
    const componentImport = (code: string) =>
      loadCsf(code, { makeTitle, fileName: 'Button.stories.ts' }).parse().componentImport;

    it.each([
      {
        code: `import { Button as B } from './Button';\nexport default { component: B };`,
        expected: { source: './Button', imported: 'Button', local: 'B' },
      },
      {
        code: `import Button from './Button';\nexport default { component: Button };`,
        expected: { source: './Button', imported: 'default', local: 'Button' },
      },
      {
        code: `import { 'my-button' as B } from 'lib';\nexport default { component: B };`,
        expected: { source: 'lib', imported: 'my-button', local: 'B' },
      },
      {
        code: `import preview from '#.storybook/preview';\nimport { Button } from './Button';\nconst meta = preview.meta({ component: Button });\nexport const A = meta.story();`,
        expected: { source: './Button', imported: 'Button', local: 'Button' },
      },
    ])('reads $expected.local from $expected.source', ({ code, expected }) => {
      expect(componentImport(code)).toEqual(expected);
    });

    it.each([
      `export default {};`,
      `const Button = () => null;\nexport default { component: Button };`,
      `import * as UI from './ui';\nexport default { component: UI.Button };`,
    ])('is undefined for %s', (code) => {
      expect(componentImport(code)).toBeUndefined();
    });
  });

  describe('beforeEach', () => {
    it('basic', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar' };
          export const A = {
            beforeEach: async () => {},
          };
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: A
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: true
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
      `);
    });
  });

  describe('globals', () => {
    it('basic', () => {
      expect(
        parse(
          dedent`
          export default { title: 'foo/bar' };
          export const A = {
            globals: { foo: 'bar' }
          };
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: A
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: true
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: false
      `);
    });
  });

  describe('module mocks', () => {
    it('alias', () => {
      expect(
        parse(
          dedent`
          import foo from '#bar.mock';
          export default { title: 'foo/bar' };
          export const A = {};
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: A
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: true
      `);
    });
    it('relative', () => {
      expect(
        parse(
          dedent`
          import foo from './bar.mock';
          export default { title: 'foo/bar' };
          export const A = {};
        `
        )
      ).toMatchInlineSnapshot(`
        meta:
          title: foo/bar
        stories:
          - id: foo-bar--a
            name: A
            __stats:
              factory: false
              play: false
              render: false
              loaders: false
              beforeEach: false
              globals: false
              tags: false
              userTags: false
              storyFn: false
              mount: false
              moduleMock: true
      `);
    });
  });

  describe('csf factories', () => {
    describe('normal', () => {
      it('meta variable', () => {
        expect(
          parse(
            dedent`
              import { config } from '#.storybook/preview'
              const meta = config.meta({ component: 'foo' });
              export const A = meta.story({})
              export const B = meta.story({})
            `
          )
        ).toMatchInlineSnapshot(`
          meta:
            component: '''foo'''
            title: Default Title
          stories:
            - id: default-title--a
              name: A
              __stats:
                factory: true
                play: false
                render: false
                loaders: false
                beforeEach: false
                globals: false
                tags: false
                userTags: false
                storyFn: false
                mount: false
                moduleMock: false
            - id: default-title--b
              name: B
              __stats:
                factory: true
                play: false
                render: false
                loaders: false
                beforeEach: false
                globals: false
                tags: false
                userTags: false
                storyFn: false
                mount: false
                moduleMock: false
        `);
      });

      it('meta variable with renamed factory', () => {
        expect(
          parse(
            dedent`
              import { boo as moo } from '#.storybook/preview'
              const meta = moo.meta({ component: 'foo' });
              export const A = meta.story({})
            `
          )
        ).toMatchInlineSnapshot(`
          meta:
            component: '''foo'''
            title: Default Title
          stories:
            - id: default-title--a
              name: A
              __stats:
                factory: true
                play: false
                render: false
                loaders: false
                beforeEach: false
                globals: false
                tags: false
                userTags: false
                storyFn: false
                mount: false
                moduleMock: false
        `);
      });

      it('meta default export', () => {
        expect(
          parse(
            dedent`
              import { config } from '#.storybook/preview'
              const meta = config.meta({ component: 'foo' });
              export default meta;
              export const A = meta.story({})
              export const B = meta.story({})
            `
          )
        ).toMatchInlineSnapshot(`
          meta:
            component: '''foo'''
            title: Default Title
          stories:
            - id: default-title--a
              name: A
              __stats:
                factory: true
                play: false
                render: false
                loaders: false
                beforeEach: false
                globals: false
                tags: false
                userTags: false
                storyFn: false
                mount: false
                moduleMock: false
            - id: default-title--b
              name: B
              __stats:
                factory: true
                play: false
                render: false
                loaders: false
                beforeEach: false
                globals: false
                tags: false
                userTags: false
                storyFn: false
                mount: false
                moduleMock: false
        `);
      });

      it('extend story', () => {
        expect(
          parse(
            dedent`
              import { config } from '#.storybook/preview'
              const meta = config.meta({ component: 'foo' });
              export default meta;
              export const A = meta.story({})
              export const B = A.extend({})
            `
          )
        ).toMatchInlineSnapshot(`
          meta:
            component: '''foo'''
            title: Default Title
          stories:
            - id: default-title--a
              name: A
              __stats:
                factory: true
                play: false
                render: false
                loaders: false
                beforeEach: false
                globals: false
                tags: false
                userTags: false
                storyFn: false
                mount: false
                moduleMock: false
            - id: default-title--b
              name: B
              __stats:
                factory: true
                play: false
                render: false
                loaders: false
                beforeEach: false
                globals: false
                tags: false
                userTags: false
                storyFn: false
                mount: false
                moduleMock: false
        `);
      });

      it('combines the tags of the parent stories of an extend call', () => {
        const { stories } = loadCsf(
          dedent`
            import { config } from '#.storybook/preview'
            const meta = config.meta({ component: 'foo' });
            const Base = meta.story({ tags: ['base'], play: async () => {} });
            export const A = Base.extend({ tags: ['a'] });
            export const B = A.extend({});
            export const C = A.extend({ tags: ['!base', 'c'] });
            export const D = meta.story({ tags: ['d'] });
          `,
          { makeTitle }
        ).parse();

        expect(Object.fromEntries(stories.map(({ name, tags }) => [name, tags]))).toEqual({
          A: ['base', 'a', 'play-fn'],
          B: ['base', 'a', 'play-fn'],
          C: ['base', 'a', '!base', 'c', 'play-fn'],
          D: ['d'],
        });
      });

      it('combines the tags of a parent story that the extend call reads through an alias', () => {
        const { stories } = loadCsf(
          dedent`
            import { config } from '#.storybook/preview'
            const meta = config.meta({ component: 'foo' });
            export const A = meta.story({ tags: ['a'], play: async () => {} });
            const Alias = A;
            export const B = Alias.extend({ tags: ['b'] });
          `,
          { makeTitle }
        ).parse();

        expect(Object.fromEntries(stories.map(({ name, tags }) => [name, tags]))).toEqual({
          A: ['a', 'play-fn'],
          B: ['a', 'b', 'play-fn'],
        });
      });

      it('indexes a story whose parent story is not exported and has tags it cannot read', () => {
        const { stories } = loadCsf(
          dedent`
            import { config } from '#.storybook/preview'
            import { sharedTags } from './tags';
            const meta = config.meta({ component: 'foo' });
            const Base = meta.story({ tags: sharedTags });
            const Spread = meta.story({ tags: [...sharedTags, 'spread'], play: async () => {} });
            export const A = Base.extend({ tags: ['a'] });
            export const B = Spread.extend({ tags: ['b'] });
          `,
          { makeTitle }
        ).parse();

        expect(Object.fromEntries(stories.map(({ name, tags }) => [name, tags]))).toEqual({
          A: ['a'],
          B: ['b', 'play-fn'],
        });
      });

      it('story test - index snapshot', () => {
        expect(
          parse(
            dedent`
              import { config } from '#.storybook/preview'
              const meta = config.meta({ component: 'foo' });
              export default meta;
              export const A = meta.story({ args: { label: 'foo' } })
              A.test('simple test', async () => {})
            `
          )
        ).toMatchInlineSnapshot(`
          meta:
            component: '''foo'''
            title: Default Title
          stories:
            - id: default-title--a
              name: A
              __stats:
                factory: true
                tests: true
                play: false
                render: false
                loaders: false
                beforeEach: false
                globals: false
                tags: false
                userTags: false
                storyFn: false
                mount: false
                moduleMock: false
        `);
      });

      it('story test - parsing', () => {
        const data = loadCsf(
          dedent`
            import { config } from '#.storybook/preview'
            const meta = config.meta({ component: 'foo' });
            export default meta;
            export const A = meta.story({ args: { label: 'foo' } })
            A.test('simple test', async () => {})
            A.test('with overrides', { args: { label: 'bar' } }, async () => {})
            const runTest = () => {}
            A.test('with function reference', runTest)
            A.test('with function call', runTest())
          `,
          { makeTitle }
        ).parse();
        const story = data._stories['A'];
        expect(story.__stats.tests).toBe(true);

        const storyTests = data.getStoryTests('A');
        expect(storyTests).toHaveLength(4);
        expect(storyTests[0].name).toBe('simple test');
        expect(storyTests[1].name).toBe('with overrides');
        expect(storyTests[2].name).toBe('with function reference');
        expect(storyTests[3].name).toBe('with function call');
        expect(storyTests[0].function).toBeDefined();
        expect(storyTests[1].function).toBeDefined();
        expect(storyTests[2].function).toBeDefined();
        expect(storyTests[3].function).toBeDefined();
      });

      it('story name', () => {
        expect(
          parse(
            dedent`
              import { config } from '#.storybook/preview'
              const meta = config.meta({ component: 'foo' });
              export const A = meta.story({ name: 'bar'})
            `
          )
        ).toMatchInlineSnapshot(`
          meta:
            component: '''foo'''
            title: Default Title
          stories:
            - id: default-title--a
              name: bar
              __stats:
                factory: true
                play: false
                render: false
                loaders: false
                beforeEach: false
                globals: false
                tags: false
                userTags: false
                storyFn: false
                mount: false
                moduleMock: false
        `);
      });

      it('Object export with no-args render', () => {
        expect(
          parse(
            dedent`
              import { config } from '#.storybook/preview'
              const meta = config.meta({ title: 'foo/bar' });
              export const A = meta.story({
                render: () => {}
              })
            `,
            true
          )
        ).toMatchInlineSnapshot(`
          meta:
            title: foo/bar
          stories:
            - id: foo-bar--a
              name: A
              parameters:
                __isArgsStory: false
                __id: foo-bar--a
              __stats:
                factory: true
                play: false
                render: true
                loaders: false
                beforeEach: false
                globals: false
                tags: false
                userTags: false
                storyFn: false
                mount: false
                moduleMock: false
        `);
      });

      it('Object export with args render', () => {
        expect(
          parse(
            dedent`
            import { config } from '#.storybook/preview'
            const meta = config.meta({ title: 'foo/bar' });
            export const A = meta.story({
              render: (args) => {}
            });
          `,
            true
          )
        ).toMatchInlineSnapshot(`
          meta:
            title: foo/bar
          stories:
            - id: foo-bar--a
              name: A
              parameters:
                __isArgsStory: true
                __id: foo-bar--a
              __stats:
                factory: true
                play: false
                render: true
                loaders: false
                beforeEach: false
                globals: false
                tags: false
                userTags: false
                storyFn: false
                mount: false
                moduleMock: false
        `);
      });

      it('meta variable with .type() chaining', () => {
        expect(
          parse(
            dedent`
              import { config } from '#.storybook/preview'
              const meta = config.type<{ args: { label: string } }>().meta({ component: 'foo' });
              export const A = meta.story({})
              export const B = meta.story({})
            `
          )
        ).toMatchInlineSnapshot(`
          meta:
            component: '''foo'''
            title: Default Title
          stories:
            - id: default-title--a
              name: A
              __stats:
                factory: true
                play: false
                render: false
                loaders: false
                beforeEach: false
                globals: false
                tags: false
                userTags: false
                storyFn: false
                mount: false
                moduleMock: false
            - id: default-title--b
              name: B
              __stats:
                factory: true
                play: false
                render: false
                loaders: false
                beforeEach: false
                globals: false
                tags: false
                userTags: false
                storyFn: false
                mount: false
                moduleMock: false
        `);
      });

      it('story typed with meta.type<>()', () => {
        const parsed = loadCsf(
          dedent`
            import { config } from '#.storybook/preview'
            const meta = config.meta({ component: 'foo' });
            export const A = meta.story({})
            export const B = meta.type<{ args: { icon: string } }>().story({ name: 'Typed' })
            export const C = meta.type<{ args: { icon: string } }>().type<{ args: { size: number } }>().story()
          `,
          { makeTitle }
        ).parse();

        expect(parsed.stories).toMatchObject([
          { id: 'default-title--a', name: 'A', __stats: { factory: true } },
          { id: 'default-title--b', name: 'Typed', __stats: { factory: true } },
          { id: 'default-title--c', name: 'C', __stats: { factory: true } },
        ]);
      });
    });
    describe('errors', () => {
      it('multiple meta variables', () => {
        expect(() =>
          parse(
            dedent`
            import { config } from '#.storybook/preview'
            const foo = config.meta({ component: 'foo' });
            export const A = foo.story({})
            const bar = config.meta({ component: 'bar' });
            export const B = bar.story({})
        `
          )
        ).toThrowErrorMatchingInlineSnapshot(`
          [MultipleMetaError: CSF: multiple meta objects (line 4, col 24)

          More info: https://storybook.js.org/docs/writing-stories?ref=error#default-export]
        `);
      });

      it('default export and meta', () => {
        expect(() =>
          parse(
            dedent`
            import { config } from '#.storybook/preview'
            export default { title: 'atoms/foo' };
            const meta = config.meta({ component: 'foo' });
            export const A = meta.story({})
            export const B = meta.story({})
        `
          )
        ).toThrowErrorMatchingInlineSnapshot(`
          [MultipleMetaError: CSF: multiple meta objects (line 3, col 25)

          More info: https://storybook.js.org/docs/writing-stories?ref=error#default-export]
        `);
      });

      it('meta and default export', () => {
        expect(() =>
          parse(
            dedent`
            import { config } from '#.storybook/preview'
            const meta = config.meta({ component: 'foo' });
            export default { title: 'atoms/foo' };
            export const A = meta.story({})
            export const B = meta.story({})
        `
          )
        ).toThrowErrorMatchingInlineSnapshot(`
          [MultipleMetaError: CSF: multiple meta objects (line 3, col 15)

          More info: https://storybook.js.org/docs/writing-stories?ref=error#default-export]
        `);
      });

      it('bad preview import', () => {
        // Only throws when the variable is named "preview" to avoid false positives
        // from libraries like Zod that have their own .meta() methods
        expect(() =>
          parse(
            dedent`
            import { preview } from '#.storybook/bad-preview'
            const meta = preview.meta({ component: 'foo' });
            export const A = meta.story({})
        `
          )
        ).toThrowErrorMatchingInlineSnapshot(`
          [BadMetaError: CSF: meta() factory must be imported from .storybook/preview configuration (line 1, col 0)

          More info: https://storybook.js.org/docs/writing-stories?ref=error#default-export]
        `);
      });

      it('local defineConfig', () => {
        expect(() =>
          parse(
            dedent`
            import { defineConfig } from '@storybook/react/preview';
            const config = defineConfig({ });
            const meta = config.meta({ component: 'foo' });
            export const A = meta.story({})
        `
          )
        ).toThrowErrorMatchingInlineSnapshot(`
          [BadMetaError: CSF: meta() factory must be imported from .storybook/preview configuration (line 4, col 28)

          More info: https://storybook.js.org/docs/writing-stories?ref=error#default-export]
        `);
      });

      it('skips non-factory exports in factory files', () => {
        const parsed = loadCsf(
          dedent`
            import { config } from '#.storybook/preview'
            const meta = config.meta({ component: 'foo' });
            export const A = meta.story({})
            export const B = {}
            export const someHelper = () => {}
          `,
          { makeTitle }
        ).parse();
        // Only factory stories are indexed, non-factory exports are skipped
        expect(Object.keys(parsed._stories)).toEqual(['A']);
      });

      it('reads factory stories exported with export specifiers', () => {
        const parsed = loadCsf(
          dedent`
            import { config } from '#.storybook/preview'
            const meta = config.meta({ component: 'foo' });
            const $__Button = meta.story({ tags: ['a'] });
            const $__Typed = meta.story({ tags: ['b'] }) satisfies ReturnType<typeof meta.story>;
            const someHelper = () => {};
            function helperFunction() {}
            class HelperClass {}
            export { $__Button as Button, $__Typed as Typed, someHelper, helperFunction, HelperClass };
            export { Other } from './Other.stories';
            import { Imported } from './Imported.stories';
            export { Imported };
          `,
          { makeTitle }
        ).parse();

        expect(
          parsed.stories.map(({ name, tags, __stats }) => ({
            name,
            tags,
            factory: __stats.factory,
          }))
        ).toEqual([
          { name: 'Button', tags: ['a'], factory: true },
          { name: 'Typed', tags: ['b'], factory: true },
          { name: 'Other', tags: undefined, factory: undefined },
          { name: 'Imported', tags: undefined, factory: undefined },
        ]);
      });

      it('reads a .story() call behind an export specifier as a plain story in a non-factory file', () => {
        const parsed = loadCsf(
          dedent`
            export default { title: 'foo' };
            const Local = api.story({ tags: ['a'] });
            export { Local as Story };
          `,
          { makeTitle }
        ).parse();

        expect(
          parsed.stories.map(({ name, tags, __stats }) => ({
            name,
            tags,
            factory: __stats.factory,
          }))
        ).toEqual([{ name: 'Story', tags: undefined, factory: undefined }]);
      });

      it('excludeStories still works with factories', () => {
        const parsed = loadCsf(
          dedent`
            import { config } from '#.storybook/preview'
            const meta = config.meta({ component: 'foo', excludeStories: ['B'] });
            export const A = meta.story({})
            export const B = meta.story({})
          `,
          { makeTitle }
        ).parse();
        // B is excluded via excludeStories
        expect(Object.keys(parsed._stories)).toEqual(['A']);
      });

      it('factory stories in non-factory file', () => {
        expect(() =>
          parse(
            dedent`
              import { meta } from 'somewhere';
              export default { title: 'atoms/foo' };
              export const A = {}
              export const B = meta.story({})
            `
          )
        ).toThrowErrorMatchingInlineSnapshot(`
          [MixedFactoryError: CSF: expected non-factory story (line 4, col 28)

          More info: https://storybook.js.org/docs/writing-stories?ref=error#default-export]
        `);
      });

      it('ignores unrelated .meta() calls on imported variables (e.g., Zod v4)', () => {
        // This should NOT throw - mySchema.meta() is not a CSF Factory call
        // See: https://github.com/storybookjs/storybook/issues/33654
        const parsed = loadCsf(
          dedent`
            import { mySchema } from './schemas';

            const validatedSchema = mySchema.meta({ description: 'Value' });

            export default {
              title: 'Example',
              component: () => null,
            };

            export const Default = {};
          `,
          { makeTitle }
        ).parse();

        expect(parsed._meta).toMatchInlineSnapshot(`
          title: Example
          component: () => null
        `);
        expect(Object.keys(parsed._stories)).toEqual(['Default']);
      });

      it('ignores chained .meta() calls from libraries like Zod', () => {
        // More complex Zod-like patterns should also work
        const parsed = loadCsf(
          dedent`
            import { z } from 'zod';
            import { mySchema } from './schemas';

            const workingSchema = z.object({
              name: z.string().meta({ description: 'Name' }),
            });

            const failingSchema = z.object({
              value: mySchema.meta({ description: 'Value' }),
            });

            export default {
              title: 'Example',
              component: () => null,
            };

            export const Default = {};
          `,
          { makeTitle }
        ).parse();

        expect(parsed._meta?.title).toBe('Example');
        expect(Object.keys(parsed._stories)).toEqual(['Default']);
      });
    });
  });
});

describe('isModuleMock', () => {
  it('prefix', () => {
    expect(isModuleMock('#foo.mock')).toBe(true);
    expect(isModuleMock('./foo.mock')).toBe(true);
    expect(isModuleMock('../foo.mock')).toBe(true);
    expect(isModuleMock('/foo.mock')).toBe(true);

    expect(isModuleMock('foo.mock')).toBe(false);
    expect(isModuleMock('@/foo.mock')).toBe(false);
  });
  it('sufixes', () => {
    expect(isModuleMock('#foo.mock.js')).toBe(true);
    expect(isModuleMock('#foo.mock.mjs')).toBe(true);
    expect(isModuleMock('#foo.mock.vue')).toBe(true);

    expect(isModuleMock('#foo.mocktail')).toBe(false);
    expect(isModuleMock('#foo.mock.test.ts')).toBe(false);
  });
});

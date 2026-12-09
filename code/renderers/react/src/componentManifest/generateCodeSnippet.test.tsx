import { describe, expect, it, test } from 'vitest';

import { loadCsf } from 'storybook/internal/csf-tools';
import {
  argChanges,
  fillTemplate,
  formatTemplate,
  printValue,
  stripHoles,
} from 'storybook/internal/docs-tools';
import type { Args } from 'storybook/internal/types';
import { readMarkup } from 'storybook/internal/common';

import { dedent } from 'ts-dedent';

import { printHole } from '../docs/print-hole.ts';
import { getCodeSnippet, markupRangeOf } from './generateCodeSnippet.ts';

const load = (code: string) =>
  loadCsf(code, {
    makeTitle: (userTitle?: string) => userTitle ?? 'title',
  }).parse();

function generateExample(code: string) {
  const csf = load(code);

  const snippets = Object.keys(csf._storyExports).map(
    (name) => getCodeSnippet(csf, name, csf._meta?.component ?? 'ComponentTitle').snippet
  );

  return snippets.join('\n');
}

/** Snippet plus what it still depends on, for the cases that resolve names rather than values. */
function generateResolved(code: string) {
  const csf = load(code);

  return Object.keys(csf._storyExports).map((name) => {
    const snippet = getCodeSnippet(csf, name, csf._meta?.component ?? 'ComponentTitle');
    return {
      snippet: snippet.snippet,
      imports: snippet.imports.map((ref) => `${ref.importName} from ${ref.importId}`),
      unresolved: snippet.unresolved,
    };
  });
}

function withCSF3(body: string) {
  return dedent`
    import type { Meta } from '@storybook/react';
    import { Button } from '@design-system/button';

    const meta: Meta<typeof Button> = {
      component: Button,
      args: {
        children: 'Click me'
      }
    };
    export default meta;

    ${body}
  `;
}

function withCSF4(body: string) {
  return dedent`
    import preview from './preview';
    import { Button } from '@design-system/button';
    
    const meta = preview.meta({
      component: Button,
      args: {
        children: 'Click me'
      }
    });
    
    ${body}
  `;
}

test('Default', () => {
  const input = withCSF3(`
    export const Default: Story = {};
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const Default = () => <Button>Click me</Button>;"`
  );
});

test('Synthesizes self-closing when no children', () => {
  const input = dedent`
    import type { Meta } from '@storybook/react';
    import { Button } from '@design-system/button';

    const meta: Meta<typeof Button> = {
      component: Button,
    };
    export default meta;

    export const NoChildren: Story = {};
  `;
  expect(generateExample(input)).toMatchInlineSnapshot(`"const NoChildren = () => <Button />;"`);
});

test('Default satisfies or as', () => {
  const input = withCSF3(`
    export const Default = {} satisfies Story;
    export const Other = {} as Story;
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `
    "const Default = () => <Button>Click me</Button>;
    const Other = () => <Button>Click me</Button>;"
  `
  );
});

test('Edge case identifier we can not find', () => {
  const input = withCSF3(`
    export const Default = someImportOrWhatever;
  `);
  expect(() => generateExample(input)).toThrowErrorMatchingInlineSnapshot(
    `
    [SyntaxError: Expected story to be csf factory, function or an object expression
    (13:27)
    > 13 |     export const Default = someImportOrWhatever;
         |                            ^]
  `
  );
});

test('Default- CSF4', () => {
  const input = withCSF4(`
    export const Default = meta.story({});
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const Default = () => <Button>Click me</Button>;"`
  );
});

test('StoryWithoutArguments - CSF4', () => {
  const input = withCSF4(`
    export const StoryWithoutArguments = meta.story();
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const StoryWithoutArguments = () => <Button>Click me</Button>;"`
  );
});

test('Replace children', () => {
  const input = withCSF3(dedent`
    export const WithEmoji: Story = {
      args: {
        children: '🚀Launch'
      }
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const WithEmoji = () => <Button>🚀Launch</Button>;"`
  );
});

test('Boolean', () => {
  const input = withCSF3(dedent`
    export const Disabled: Story = {
      args: {
        disabled: true
      }
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const Disabled = () => <Button disabled>Click me</Button>;"`
  );
});

test('JSX Children', () => {
  const input = withCSF3(dedent`
    export const LinkButton: Story = {
      args: {
        children: <a href="/some-link">This is a link</a>,
      }
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `
    "const LinkButton = () => (
      <Button>
        <a href="/some-link">This is a link</a>
      </Button>
    );"
  `
  );
});

test('Object', () => {
  const input = withCSF3(dedent`
    export const ObjectArgs: Story = {
      args: {
        string: 'string',
        number: 1,
        object: { an: 'object'},
        complexObject: {...{a: 1}, an: 'object'},
        array: [1,2,3]
      }
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `
    "const ObjectArgs = () => (
      <Button
        string="string"
        number={1}
        object={{ an: 'object'}}
        complexObject={{...{a: 1}, an: 'object'}}
        array={[1,2,3]}
      >
        Click me
      </Button>
    );"
  `
  );
});

test('CSF1', () => {
  const input = withCSF3(dedent`
    export const CSF1: StoryFn = () => <Button label="String"></Button>;
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const CSF1 = () => <Button label="String"></Button>;"`
  );
});

test('Local function story reference', () => {
  const input = withCSF3(dedent`
    const ParagraphStory = () => <Button />;
    export const Example = ParagraphStory;
  `);
  expect(generateExample(input)).toBe('const Example = () => <Button />;');
});

test('CSF2', () => {
  const input = withCSF3(dedent`
    export const CSF2: StoryFn = (args) => <Button {...args} label="String"></Button>;
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const CSF2 = () => <Button label="String">Click me</Button>;"`
  );
});

test('CSF2 - Template.bind', () => {
  const input = withCSF3(dedent`
    const Template = (args) => <Button {...args} label="String"></Button>
    export const CSF2: StoryFn = Template.bind({});
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const CSF2 = () => <Button label="String">Click me</Button>;"`
  );
});

test('CSF2 - with args', () => {
  const input = withCSF3(dedent`
    const Template = (args) => <Button {...args} override="overide" />;
    export const CSF2: StoryFn = Template.bind({});
    CSF2.args = { foo: 'bar', override: 'value' }
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const CSF2 = () => <Button foo=\"bar\" override=\"overide\">Click me</Button>;"`
  );
});

test('render: Template (identifier referencing local function)', () => {
  const input = withCSF3(dedent`
    const Template = (args) => <Button {...args} label="String"></Button>
    export const Interactive: Story = { render: Template }
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const Interactive = () => <Button label="String">Click me</Button>;"`
  );
});

test('render: Template (identifier referencing local function declaration)', () => {
  const input = withCSF3(dedent`
    function Template(args) { return <Button {...args} label="String"></Button> }
    export const Interactive: Story = { render: Template }
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"function Interactive() { return <Button label="String">Click me</Button> }"`
  );
});

test('render: Template (identifier referencing unresolvable function)', () => {
  // When Template can't be resolved (e.g. imported), fall back to no-function JSX synthesis
  const input = withCSF3(dedent`
    export const Interactive: Story = { render: Template }
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const Interactive = () => <Button>Click me</Button>;"`
  );
});

test('Custom Render', () => {
  const input = withCSF3(dedent`
    export const CustomRender: Story = { render: () => <Button label="String"></Button> }
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const CustomRender = () => <Button label="String"></Button>;"`
  );
});

test('CustomRenderWithOverideArgs only', async () => {
  const input = withCSF3(
    `export const CustomRenderWithOverideArgs = {
      render: (args) => <Button {...args} override="overide">Render</Button>,
      args: { foo: 'bar', override: 'value' }
    };`
  );
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const CustomRenderWithOverideArgs = () => <Button foo="bar" override="overide">Render</Button>;"`
  );
});

test('Meta level render: Template (identifier referencing local function)', async () => {
  const input = dedent`
    import type { Meta } from '@storybook/react';
    import { Button } from '@design-system/button';

    const Template = (args) => <Button {...args} override="overide" />;

    const meta: Meta<typeof Button> = {
      render: Template,
      args: {
        children: 'Click me'
      }
    };
    export default meta;

    export const CustomRenderWithOverideArgs = {
      args: { foo: 'bar', override: 'value' }
    };
  `;
  expect(generateExample(input)).toMatchInlineSnapshot(
    `
    "const CustomRenderWithOverideArgs = () => <Button
      foo="bar"
      override="overide"
    >
      Click me
    </Button>;"
  `
  );
});

test('Meta level render: Template (identifier referencing unresolvable function)', async () => {
  const input = dedent`
    import type { Meta } from '@storybook/react';
    import { Button } from '@design-system/button';

    const meta: Meta<typeof Button> = {
      component: Button,
      render: Template,
      args: {
        children: 'Click me'
      }
    };
    export default meta;

    export const Fallback = {
      args: { foo: 'bar' }
    };
  `;
  // Falls back to no-function JSX synthesis using component name
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const Fallback = () => <Button foo="bar">Click me</Button>;"`
  );
});

test('Story unresolvable render does not fall back to meta render', async () => {
  // When a story has `render: ImportedTemplate` (unresolvable) and meta has an inline render,
  // the story's render should take precedence — fall through to no-function JSX synthesis,
  // NOT use meta's render function.
  const input = dedent`
    import type { Meta } from '@storybook/react';
    import { Button } from '@design-system/button';

    const meta: Meta<typeof Button> = {
      component: Button,
      render: (args) => <Button {...args} extra="from-meta" />,
      args: {
        children: 'Click me'
      }
    };
    export default meta;

    export const StoryWithImportedRender = {
      render: ImportedTemplate,
      args: { label: 'hello' }
    };
  `;
  // Should NOT contain extra="from-meta" — that would mean meta's render leaked through
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const StoryWithImportedRender = () => <Button label="hello">Click me</Button>;"`
  );
});

test('Meta level render', async () => {
  const input = dedent`
    import type { Meta } from '@storybook/react';
    import { Button } from '@design-system/button';

    const meta: Meta<typeof Button> = {
      render: (args) => <Button {...args} override="overide" />,
      args: {
        children: 'Click me'
      }
    };
    export default meta;

    export const CustomRenderWithOverideArgs = {
      args: { foo: 'bar', override: 'value' }
    };
  `;
  expect(generateExample(input)).toMatchInlineSnapshot(
    `
    "const CustomRenderWithOverideArgs = () => <Button
      foo="bar"
      override="overide"
    >
      Click me
    </Button>;"
  `
  );
});

test('CustomRenderWithNoArgs only', async () => {
  const input = withCSF3(
    `export const CustomRenderWithNoArgs = {
      render: (args) => <Button {...args}>Render</Button>
    };`
  );
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const CustomRenderWithNoArgs = () => <Button>Render</Button>;"`
  );
});

test('CustomRenderWithDuplicateOnly only', async () => {
  const input = withCSF3(
    `export const CustomRenderWithDuplicateOnly = {
      render: (args) => <Button {...args} override="overide">Render</Button>,
      args: { override: 'value' }
    };`
  );
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const CustomRenderWithDuplicateOnly = () => <Button override="overide">Render</Button>;"`
  );
});

test('CustomRenderWithMultipleSpreads only', async () => {
  const input = withCSF3(
    `export const CustomRenderWithMultipleSpreads = {
      render: (args) => <Button foo="a" {...args} bar="b" {...args} baz="c">Render</Button>,
      args: { qux: 'q' }
    };`
  );
  expect(generateExample(input)).toMatchInlineSnapshot(
    `
    "const CustomRenderWithMultipleSpreads = () => <Button
      foo="a"
      qux="q"
      bar="b"
      baz="c"
    >Render</Button>;"
  `
  );
});

test('CustomRenderBlockBody only', async () => {
  const input = withCSF3(
    `export const CustomRenderBlockBody = {
      render: (args) => { return <Button {...args}>Render</Button> },
      args: { foo: 'bar' }
    };`
  );
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const CustomRenderBlockBody = () => { return <Button foo="bar">Render</Button> };"`
  );
});

test('async render with a block body', async () => {
  const input = withCSF3(
    `export const AsyncRender = {
      render: async (args) => {
        const data = await load();
        return <Button {...args} data={data}>Render</Button>;
      },
      args: { foo: 'bar' }
    };`
  );
  expect(generateExample(input)).toMatchInlineSnapshot(`
    "const AsyncRender = async () => {
      const data = await load();
      return <Button foo="bar" data={data}>Render</Button>;
    };"
  `);
});

test('template literal inside a render body keeps its lines', async () => {
  const input = withCSF3(
    `export const Template = {
      render: (args) => {
        const code = \`line1
line2\`;
        return <Button {...args}>{code}</Button>;
      },
      args: { foo: 'bar' }
    };`
  );
  expect(generateExample(input)).toMatchInlineSnapshot(`
    "const Template = () => {
      const code = \`line1
    line2\`;
      return <Button foo="bar">{code}</Button>;
    };"
  `);
});

test('ObjectFalsyArgs only', async () => {
  const input = withCSF3(
    `export const ObjectFalsyArgs = {
      args: { disabled: false, count: 0, empty: '' }
    };`
  );
  expect(generateExample(input)).toMatchInlineSnapshot(
    `
    "const ObjectFalsyArgs = () => (
      <Button disabled={false} count={0} empty="">
        Click me
      </Button>
    );"
  `
  );
});

test('ObjectUndefinedNull only', async () => {
  const input = withCSF3(
    `export const ObjectUndefinedNull = {
      args: { thing: undefined, nada: null }
    };`
  );
  expect(generateExample(input)).toMatchInlineSnapshot(
    `
    "const ObjectUndefinedNull = () => (
      <Button thing={undefined} nada={null}>
        Click me
      </Button>
    );"
  `
  );
});

test('ObjectDataAttr only', async () => {
  const input = withCSF3(
    `export const ObjectDataAttr = {
      args: { 'data-test-id': 'x' }
    };`
  );
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const ObjectDataAttr = () => <Button data-test-id="x">Click me</Button>;"`
  );
});

test('ObjectDollarAttr only', async () => {
  const input = withCSF3(
    `export const ObjectDollarAttr = {
      args: { $direction: 'row', gap$: '3', 'data.x': 1 }
    };`
  );
  expect(generateExample(input)).toMatchInlineSnapshot(`
    "const ObjectDollarAttr = () => (
      <Button $direction="row" gap$="3" {...{ "data.x": 1 }}>
        Click me
      </Button>
    );"
  `);
});

test('ObjectInvalidAttr only', async () => {
  const input = withCSF3(
    `export const ObjectInvalidAttr = {
      args: { '1x': 'a', 'bad key': 'b', '@foo': 'c', '-dash': 'd' }
    };`
  );
  expect(generateExample(input)).toMatchInlineSnapshot(
    `
    "const ObjectInvalidAttr = () => (
      <Button {...{ "1x": 'a', "bad key": 'b', "@foo": 'c', "-dash": 'd' }}>
        Click me
      </Button>
    );"
  `
  );
});

test('Inline nested args in child element (string)', () => {
  const input = withCSF3(dedent`
    export const NestedInline: Story = {
      render: (args) => <Button><OtherElement prop={args.foo} /></Button>,
      args: { foo: 'bar' }
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const NestedInline = () => <Button><OtherElement prop="bar" /></Button>;"`
  );
});

test('Inline nested args in child element (boolean)', () => {
  const input = withCSF3(dedent`
    export const NestedBoolean: Story = {
      render: (args) => <Button><OtherElement active={args.active} /></Button>,
      args: { active: true }
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const NestedBoolean = () => <Button><OtherElement active /></Button>;"`
  );
});

test('Remove nested attr when arg is null/undefined', () => {
  const input = withCSF3(dedent`
    export const NestedRemove: Story = {
      render: (args) => <Button><OtherElement gone={args.gone} /></Button>,
      args: { gone: null }
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const NestedRemove = () => <Button><OtherElement gone={null} /></Button>;"`
  );
});

test('Inline args.children when used as child expression', () => {
  const input = withCSF3(dedent`
    export const ChildrenExpr: Story = {
      render: (args) => <Button>{args.children}</Button>
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const ChildrenExpr = () => <Button>Click me</Button>;"`
  );
});

// Deeper tree examples

test('Deeply nested prop replacement (string)', () => {
  const input = withCSF3(dedent`
    export const DeepNestedProp: Story = {
      render: (args) => (
        <Button>
          <Level1>
            <Level2>
              <Leaf val={args.foo} />
            </Level2>
          </Level1>
        </Button>
      ),
      args: { foo: 'bar' }
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `
    "const DeepNestedProp = () => <Button>
      <Level1>
        <Level2>
          <Leaf val="bar" />
        </Level2>
      </Level1>
    </Button>;"
  `
  );
});

test('Deeply nested prop replacement (boolean)', () => {
  const input = withCSF3(dedent`
    export const DeepNestedBoolean: Story = {
      render: (args) => (
        <Button>
          <Level1>
            <Level2>
              <Leaf active={args.active} />
            </Level2>
          </Level1>
        </Button>
      ),
      args: { active: true }
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `
    "const DeepNestedBoolean = () => <Button>
      <Level1>
        <Level2>
          <Leaf active />
        </Level2>
      </Level1>
    </Button>;"
  `
  );
});

test('Deeply nested children expression', () => {
  const input = withCSF3(dedent`
    export const DeepNestedChildren: Story = {
      render: (args) => (
        <Button>
          <Level1>
            <Level2>{args.children}</Level2>
          </Level1>
        </Button>
      )
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `
    "const DeepNestedChildren = () => <Button>
      <Level1>
        <Level2>Click me</Level2>
      </Level1>
    </Button>;"
  `
  );
});

test('Deeply nested multiple replacements', () => {
  const input = withCSF3(dedent`
    export const DeepNestedMultiple: Story = {
      render: (args) => (
        <Button>
          <Level1>
            <Leaf1 a={args.a} />
            <Level2>
              <Leaf2 b={args.b} />
            </Level2>
          </Level1>
        </Button>
      ),
      args: { a: 'x', b: 'y' }
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `
    "const DeepNestedMultiple = () => <Button>
      <Level1>
        <Leaf1 a="x" />
        <Level2>
          <Leaf2 b="y" />
        </Level2>
      </Level1>
    </Button>;"
  `
  );
});

test('Deeply nested multiple replacements and using args spread', () => {
  const input = withCSF3(dedent`
    export const DeepNestedMultiple: Story = {
      render: (args) => (
        <Button {...args}>
          <Level1>
            <Leaf1 a={args.a} />
            <Level2>
              <Leaf2 b={args.b} />
            </Level2>
          </Level1>
        </Button>
      ),
      args: { a: 'x', b: 'y' }
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `
    "const DeepNestedMultiple = () => <Button a="x" b="y">
      <Level1>
        <Leaf1 a="x" />
        <Level2>
          <Leaf2 b="y" />
        </Level2>
      </Level1>
    </Button>;"
  `
  );
});

test('top level args injection and spreading in different places', async () => {
  const input = withCSF3(dedent`
    export const MultipleSpreads: Story = {
      args: { disabled: false, count: 0, empty: '' },
      render: (args) => (
        <div count={args.count}>
          <Button {...args} />
          <Button {...args} />
        </div>
      ),
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(`
    "const MultipleSpreads = () => <div count={0}>
      <Button disabled={false} count={0} empty="">Click me</Button>
      <Button disabled={false} count={0} empty="">Click me</Button>
    </div>;"
  `);
});

test('allow top level export functions', async () => {
  const input = withCSF3(dedent`
    export function Usage(args) {
      return (
        <div style={{ padding: 40 }}>
          <Button {...args}></Button>
        </div>
      );
    }
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(`
    "function Usage() {
      return (
        <div style={{ padding: 40 }}>
          <Button>Click me</Button>
        </div>
      );
    }"
  `);
});

test('render method shorthand resolves like a render function', () => {
  const input = withCSF3(dedent`
    export const Default: Story = {
      render(args) {
        return <Button {...args}>method body</Button>;
      }
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(`
    "const Default = () => {
      return <Button>method body</Button>;
    };"
  `);
});

test('a render shadowed by a later spread stays the snippet, not the synthesized fallback', () => {
  const input = withCSF3(dedent`
    const base = {};
    export const Default: Story = {
      render: (args) => <Button {...args}>custom body</Button>,
      ...base,
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const Default = () => <Button>custom body</Button>;"`
  );
});

test('a spread of a local const object contributes its args', () => {
  const input = withCSF3(dedent`
    const shared = { primary: true, size: 'large' };
    export const Default: Story = { args: { ...shared, label: 'local' } };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `
    "const Default = () => (
      <Button primary size="large" label="local">
        Click me
      </Button>
    );"
  `
  );
});

test("a spread of a sibling story's args contributes the args it does not override", () => {
  const input = withCSF3(dedent`
    export const Base: Story = { args: { label: 'base', primary: true } };
    export const Sibling: Story = { args: { ...Base.args, label: 'sibling' } };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(`
    "const Base = () => <Button label="base" primary>Click me</Button>;
    const Sibling = () => <Button label="sibling" primary>Click me</Button>;"
  `);
});

test('a config-level spread inherits the args the story it extends declares', () => {
  const input = withCSF3(dedent`
    export const Base: Story = { args: { label: 'base', primary: true } };
    export const Inherits: Story = { ...Base };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(`
    "const Base = () => <Button label="base" primary>Click me</Button>;
    const Inherits = () => <Button label="base" primary>Click me</Button>;"
  `);
});

test("a spread of a CSF4 story's args contributes the args it does not override", () => {
  const input = withCSF4(dedent`
    export const Base = meta.story({ args: { label: 'base', primary: true } });
    export const Sibling = meta.story({ args: { ...Base.input.args, label: 'sibling' } });
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(`
    "const Base = () => <Button label="base" primary>Click me</Button>;
    const Sibling = () => <Button label="sibling" primary>Click me</Button>;"
  `);
});

test('an arg naming a local const carries the value, not the name', () => {
  const input = withCSF3(dedent`
    const LOCAL_LABEL = 'local';
    export const Default: Story = { args: { label: LOCAL_LABEL } };
  `);
  expect(generateResolved(input)).toMatchInlineSnapshot(`
    [
      {
        "imports": [],
        "snippet": "const Default = () => <Button label="local">Click me</Button>;",
        "unresolved": [],
      },
    ]
  `);
});

test('an arg naming a destructured local const carries the value it destructures', () => {
  const input = withCSF3(dedent`
    const defaults = { label: 'Save', size: 'large' };
    const { label } = defaults;
    const { size, ...rest } = defaults;
    export const Destructured: Story = { args: { label } };
    export const RestSpread: Story = { args: { ...rest, primary: true } };
    export const PlainConst: Story = { args: { label: 'Plain', size } };
  `);
  expect(generateResolved(input)).toMatchInlineSnapshot(`
    [
      {
        "imports": [],
        "snippet": "const Destructured = () => <Button label="Save">Click me</Button>;",
        "unresolved": [],
      },
      {
        "imports": [],
        "snippet": "const RestSpread = () => <Button label="Save" primary>Click me</Button>;",
        "unresolved": [],
      },
      {
        "imports": [],
        "snippet": "const PlainConst = () => <Button label="Plain" size="large">Click me</Button>;",
        "unresolved": [],
      },
    ]
  `);
});

test('an arg naming an imported value keeps the name and reports the import it needs', () => {
  const input = withCSF3(dedent`
    import { IMPORTED_LABEL } from './constants';
    export const Default: Story = { args: { label: IMPORTED_LABEL } };
  `);
  expect(generateResolved(input)).toMatchInlineSnapshot(`
    [
      {
        "imports": [
          "IMPORTED_LABEL from ./constants",
        ],
        "snippet": "const Default = () => <Button label={IMPORTED_LABEL}>Click me</Button>;",
        "unresolved": [],
      },
    ]
  `);
});

test('an imported bound story keeps its helper and resolved args', () => {
  const input = dedent`
    import { Button } from '@design-system/button';
    import { renderMatch as Match } from './match-helper';
    export default { title: 'Match', component: Button };
    export const FirstHalf = Match.bind({});
    FirstHalf.args = { home: 'Arsenal', away: 'Aston Villa' };
  `;

  expect(generateResolved(input)).toEqual([
    {
      snippet:
        'const FirstHalf = () => Match.bind({})({\n    "home": \'Arsenal\',\n    "away": \'Aston Villa\'\n});',
      imports: ['renderMatch from ./match-helper'],
      unresolved: [],
    },
  ]);
});

test('a comma expression arg keeps its parentheses', () => {
  const input = withCSF3(dedent`
    export const Synthesized: Story = { args: { label: (f(), 'x'), '2x': (f(), 'y') } };
    export const Rendered: Story = {
      args: { label: (f(), 'x'), children: (f(), 'z') },
      render: (args) => <Button {...args} />,
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(`
    "const Synthesized = () => (
      <Button label={(f(), 'x')} {...{ "2x": (f(), 'y') }}>
        Click me
      </Button>
    );
    const Rendered = () => <Button label={(f(), 'x')}>{(f(), 'z')}</Button>;"
  `);
});

test('an imported bound story keeps the parentheses of a comma expression arg', () => {
  const input = dedent`
    import { renderMatch as Match } from './match-helper';
    export default { title: 'Match' };
    export const FirstHalf = Match.bind({});
    FirstHalf.args = { home: (f(), 'Arsenal') };
  `;

  expect(generateExample(input)).toBe(
    'const FirstHalf = () => Match.bind({})({\n    "home": (f(), \'Arsenal\')\n});'
  );
});

test('args assembled at runtime are reported rather than dropped', () => {
  const input = withCSF3(dedent`
    export const Default: Story = { args: { ...buildArgs(), label: 'runtime' } };
  `);
  expect(generateResolved(input)).toMatchInlineSnapshot(`
    [
      {
        "imports": [],
        "snippet": "const Default = () => <Button label="runtime">Click me</Button>;",
        "unresolved": [
          "...buildArgs()",
        ],
      },
    ]
  `);
});

test('args assigned to a function-declaration story are inlined', () => {
  const input = withCSF3(dedent`
    export function Usage(args) {
      return <Button {...args}></Button>;
    }
    Usage.args = { label: 'assigned' };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(`
    "function Usage() {
      return <Button label="assigned">Click me</Button>;
    }"
  `);
});

test('a meta-level spread that may carry args is reported', () => {
  const input = dedent`
    import { Button } from '@design-system/button';
    declare function sharedMeta(): object;
    export default { component: Button, ...sharedMeta() };
    export const Default = { args: { label: 'x' } };
  `;
  expect(generateResolved(input)).toMatchInlineSnapshot(`
    [
      {
        "imports": [],
        "snippet": "const Default = () => <Button label="x" />;",
        "unresolved": [
          "...sharedMeta()",
        ],
      },
    ]
  `);
});

test('a body still reading args after a partial inline keeps the parameter', () => {
  const input = withCSF3(dedent`
    export function Usage(args) {
      return <Button {...args} title={args.notAnArg} />;
    }
    Usage.args = { label: 'assigned' };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(`
    "function Usage(args) {
      return <Button label="assigned" title={args.notAnArg}>Click me</Button>;
    }"
  `);
});

test('an arg value keeps a shorthand property shorthand', () => {
  const input = withCSF3(dedent`
    import { dep } from './dep';
    const base = { size: 'md' };
    export const Shorthand: Story = { args: { cfg: { dep, nested: { ...base } } } };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `
    "const Shorthand = () => (
      <Button
        cfg={{
          dep,
          nested: {
            size: 'md'
          }
        }}
      >
        Click me
      </Button>
    );"
  `
  );
});

test('a string arg prints as an attribute only when JSX reads it back unchanged', () => {
  const input = withCSF3(dedent`
    export const Strings: Story = {
      args: { quote: 'say "hi"', entity: 'a &amp; b', lines: 'a\\nb', path: 'C:\\\\temp' },
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `
    "const Strings = () => (
      <Button quote={'say "hi"'} entity={'a &amp; b'} lines={'a\\nb'} path="C:\\temp">
        Click me
      </Button>
    );"
  `
  );
});

test('children that JSX text cannot hold stay an expression', () => {
  const input = withCSF3(dedent`
    export const Braces: Story = { args: { children: 'a {b} <c>' } };
    export const Entity: Story = { args: { children: 'a &amp; b' } };
    export const Lines: Story = { args: { children: 'a\\nb' } };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(`
    "const Braces = () => <Button>{'a {b} <c>'}</Button>;
    const Entity = () => <Button>{'a &amp; b'}</Button>;
    const Lines = () => <Button>{'a\\nb'}</Button>;"
  `);
});

test('a read of a name every object inherits is not an arg', () => {
  const input = withCSF3(dedent`
    export const Inherited: Story = {
      render: (args) => <Button title={args.constructor} />,
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(
    `"const Inherited = (args) => <Button title={args.constructor} />;"`
  );
});

test('a multi-line arg lands at the indent of the line it is placed on', () => {
  const input = withCSF3(dedent`
    export const Spread: Story = {
      args: {
        style: {
          color: 'red',
        },
      },
      render: (args) => (
        <div>
          <Button {...args} />
        </div>
      ),
    };

    export const Read: Story = {
      args: {
        onClick: () => {
          console.log('clicked');
        },
      },
      render: (args) => (
        <div>
          <Button onClick={args.onClick} />
        </div>
      ),
    };

    export const Synthesized: Story = {
      args: {
        items: [
          'one',
          'two',
        ],
      },
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(`
    "const Spread = () => <div>
      <Button
        style={{
          color: 'red',
        }}
      >
        Click me
      </Button>
    </div>;
    const Read = () => <div>
      <Button onClick={() => {
        console.log('clicked');
      }} />
    </div>;
    const Synthesized = () => (
      <Button
        items={[
          'one',
          'two',
        ]}
      >
        Click me
      </Button>
    );"
  `);
});

test('a rebuilt arg object keeps its members inside the line it is placed on', () => {
  const input = withCSF3(dedent`
    const base = { color: 'red' };

    export const Rebuilt: Story = {
      args: { style: { ...base, size: 2 } },
      render: (args) => (
        <div>
          <Button {...args} />
        </div>
      ),
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(`
    "const Rebuilt = () => <div>
      <Button
        style={{
          color: 'red',
          size: 2
        }}
      >
        Click me
      </Button>
    </div>;"
  `);
});

test('a multi-line template literal arg keeps the lines of its value', () => {
  const input = withCSF3(dedent`
    export const Template: Story = {
      args: {
        code: \`first
      second\`,
      },
      render: (args) => (
        <div>
          <Button code={args.code} />
        </div>
      ),
    };
  `);
  expect(generateExample(input)).toMatchInlineSnapshot(`
    "const Template = () => <div>
      <Button code={\`first
      second\`} />
    </div>;"
  `);
});

const snippetOf = (code: string, story = 'S') =>
  getCodeSnippet(load(code), story, 'Button').snippet;

const templateOf = (code: string, story = 'S') =>
  getCodeSnippet(load(code), story, 'Button').template;

const fill = (code: string, initialArgs: Args, unmappedArgs: Args, story = 'S') =>
  fillTemplate(templateOf(code, story), argChanges({ initialArgs, unmappedArgs }), printHole);

describe('template', () => {
  // The places an arg prints, each as a story that writes the arg `arg` as `value`, the code of a
  // value.
  const places: Record<string, { arg: string; story: (value?: string) => string }> = {
    element: {
      arg: 'label',
      story: (value) => withCSF3(`export const S = { args: { ${arg('label', value)} } };`),
    },
    spread: {
      arg: 'label',
      story: (value) =>
        withCSF3(dedent`
          export const S = {
            args: { ${arg('label', value)} },
            render: (args) => (
              <div>
                <Button
                  {...args}
                  size="sm"
                />
              </div>
            ),
          };
        `),
    },
    attribute: {
      arg: 'label',
      story: (value) =>
        withCSF3(
          `export const S = { args: { ${arg('label', value)} }, render: (args) => <Button title={args.label} /> };`
        ),
    },
    'unnamed attribute': {
      arg: 'data.x',
      story: (value) => dedent`
        import { Button } from '@design-system/button';
        export default { component: Button };
        export const S = { args: { ${arg('"data.x"', value)} } };
      `,
    },
    '$ attribute': {
      arg: '$size',
      story: (value) => withCSF3(`export const S = { args: { ${arg('$size', value)} } };`),
    },
    content: {
      arg: 'children',
      story: (value) =>
        withCSF3(
          `export const S = { args: { ${arg('children', value)} }, render: (args) => <p>{args.children}</p> };`
        ),
    },
    'element end': {
      arg: 'children',
      story: (value) =>
        withCSF3(
          `export const S = { args: { ${arg('children', value)} }, render: (args) => <Button {...args} /> };`
        ),
    },
    'end of an element written with a closing tag': {
      arg: 'children',
      story: (value) =>
        withCSF3(
          `export const S = { args: { ${arg('children', value)} }, render: (args) => <Button {...args}></Button> };`
        ),
    },
    'bound story': {
      arg: 'label',
      story: (value) => dedent`
        import { Button } from '@design-system/button';
        import { renderMatch as Match } from './match-helper';
        export default { component: Button };
        export const S = Match.bind({});
        S.args = { ${arg('label', value)} };
      `,
    },
  };
  const arg = (key: string, value?: string) => (value === undefined ? '' : `${key}: ${value}`);
  const runtime = (key: string, value: unknown): Args =>
    key === 'children' ? { [key]: value } : { children: 'Click me', [key]: value };

  const values: unknown[] = [
    'Stop',
    'say "hi" & {go} <now>',
    'two\nlines',
    0,
    -1.5,
    true,
    false,
    null,
    [1, 'a'],
    { a: 1, 'b-c': [true] },
  ];

  describe.each(Object.entries(places))('%s', (_, place) => {
    it('prints the story as written while no arg changes', () => {
      const code = place.story(printValue('Go', place.arg));
      expect(stripHoles(templateOf(code))).toBe(snippetOf(code));
    });

    it.each(values)('prints a changed value as a story that writes it: %j', (value) => {
      const code = place.story(printValue('Go', place.arg));
      expect(fill(code, runtime(place.arg, 'Go'), runtime(place.arg, value))).toBe(
        snippetOf(place.story(printValue(value, place.arg)))
      );
    });
  });

  it('prints an arg a control adds to an element as a story that writes it last', () => {
    const place = places.element!;
    const initialArgs = { children: 'Click me' };
    expect(fill(place.story(), initialArgs, { ...initialArgs, label: 'Go' })).toBe(
      snippetOf(place.story('"Go"'))
    );
  });

  it('prints an arg a control adds to a spread after the args the story writes', () => {
    const code = places.spread!.story();
    expect(fill(code, { children: 'Click me' }, { children: 'Click me', label: 'Go' })).toBe(
      'const S = () => <div>\n  <Button label="Go"\n    size="sm">Click me</Button>\n</div>;'
    );
  });

  it('leaves out an arg a control clears', () => {
    const cleared = (name: string) => {
      const place = places[name]!;
      const { [place.arg]: _, ...args } = runtime(place.arg, 'Go');
      return fill(place.story('"Go"'), runtime(place.arg, 'Go'), args);
    };
    expect(cleared('element')).toBe('const S = () => <Button>Click me</Button>;');
    expect(cleared('spread')).toBe(
      'const S = () => <div>\n  <Button\n    size="sm">Click me</Button>\n</div>;'
    );
    expect(cleared('attribute')).toBe('const S = () => <Button />;');
    expect(cleared('content')).toBe('const S = () => <p></p>;');
    expect(cleared('element end')).toBe('const S = () => <Button></Button>;');
  });

  it('follows an attribute written before the spread, which the spread writes over', () => {
    const code = withCSF3(
      `export const S = { args: { label: 'Go' }, render: (args) => <Button size="small" {...args} title="T" /> };`
    );
    const initialArgs = { children: 'Click me', label: 'Go' };
    expect(fill(code, initialArgs, { ...initialArgs, size: 'large', title: 'X' })).toBe(
      'const S = () => <Button size="large" label="Go" title="T">Click me</Button>;'
    );
  });

  it('passes an arg the spread passes, also where another place reads it', () => {
    const code = withCSF3(
      `export const S = { args: { size: 'sm' }, render: (args) => <Button {...args}>{args.label}</Button> };`
    );
    const initialArgs = { size: 'sm' };
    expect(fill(code, initialArgs, { ...initialArgs, label: 'Go' })).toBe(
      'const S = (args) => <Button size="sm" label="Go">Go</Button>;'
    );
  });

  describe('an attribute before the spread that reads another arg', () => {
    const story = (args: string) =>
      withCSF3(
        `export const S = { args: { ${args} }, render: (args) => <Button title={args.label} {...args} /> };`
      );
    const code = story(`label: 'Go'`);
    const initialArgs = { children: 'Click me', label: 'Go' };

    it('follows the arg it names, which the spread writes over it, so it never prints twice', () => {
      expect(fill(code, initialArgs, { ...initialArgs, title: 'Stop' })).toBe(
        'const S = () => <Button title="Stop" label="Go">Click me</Button>;'
      );
    });

    it('keeps the value it read while the arg it reads changes', () => {
      expect(fill(code, initialArgs, { ...initialArgs, label: 'Stop' })).toBe(
        'const S = () => <Button title="Go" label="Stop">Click me</Button>;'
      );
      expect(formatTemplate(templateOf(code))).toMatchInlineSnapshot(
        `"const S = () => <Button⟦attr title ~" "⟫ title="Go"⟧⟦attr label ~" "⟫ label="Go"⟧⟦attrs * except=["title","label","children"] separator=" " ~" "⟫⟧>⟦text children⟫Click me⟧</Button>;"`
      );
    });

    it('prints the arg it names where the story sets it, as the spread does', () => {
      const both = story(`title: 'T', label: 'Go'`);
      expect(snippetOf(both)).toBe(
        'const S = () => <Button title="T" label="Go">Click me</Button>;'
      );
    });

    it('follows the arg it names from a later spread only', () => {
      const between = withCSF3(
        `export const S = { args: { label: 'Go' }, render: (args) => <Button {...args} title={args.label} {...args} /> };`
      );
      expect(fill(between, initialArgs, { ...initialArgs, title: 'Stop' })).toBe(
        'const S = () => <Button label="Go" title="Stop">Click me</Button>;'
      );
    });

    it('keeps a value over several lines as the snippet indents it', () => {
      const nested = withCSF3(dedent`
        export const S = {
          args: { list: [
            'a',
          ] },
          render: (args) => (
            <div>
              <List
                items={args.list}
                {...args}
              />
            </div>
          ),
        };
      `);
      const args = { children: 'Click me', list: ['a'] };
      expect(fill(nested, args, { ...args, size: 'lg' })).toMatchInlineSnapshot(`
        "const S = () => <div>
          <List
            items={[
              'a',
            ]}
            list={[
              'a',
            ]} size="lg">Click me</List>
        </div>;"
      `);
    });
  });

  it('fills the args a bound story writes', () => {
    const code = withCSF3(dedent`
      import { Template } from './template';
      export const S = Template.bind({});
      S.args = { label: 'Go' };
    `);
    const initialArgs = { label: 'Go' };
    expect(fill(code, initialArgs, { label: 'Stop' })).toMatchInlineSnapshot(`
      "const S = () => Template.bind({})({
          "children": 'Click me',
          "label": "Stop"
      });"
    `);
  });

  it('shows only the args that changed: no project, action or unresolved arg appears unchanged', () => {
    const code = withCSF3(dedent`
      import { base } from './base';
      export const S = {
        args: { ...base, label: 'Go', onClick: () => {} },
        render: (args) => <Button {...args} />,
      };
    `);
    // As the preview has them: a project-level `theme`, an action Storybook adds, and `variant`
    // from the spread the server cannot read.
    const initialArgs = {
      theme: 'dark',
      onHover: Object.assign(() => {}, { isAction: true }),
      variant: 'primary',
      children: 'Click me',
      label: 'Go',
      onClick: () => {},
    };
    expect(snippetOf(code)).toBe(
      'const S = () => <Button label="Go" onClick={() => {}}>Click me</Button>;'
    );
    expect(fill(code, initialArgs, { ...initialArgs, label: 'Stop' })).toBe(
      'const S = () => <Button label="Stop" onClick={() => {}}>Click me</Button>;'
    );
    expect(fill(code, initialArgs, { ...initialArgs, theme: 'light' })).toBe(
      'const S = () => <Button label="Go" onClick={() => {}} theme="light">Click me</Button>;'
    );
    expect(formatTemplate(templateOf(code))).toMatchInlineSnapshot(
      `"const S = () => <Button⟦attr label ~" "⟫ label="Go"⟧⟦attr onClick ~" "⟫ onClick={() => {}}⟧⟦attrs * except=["label","onClick","children"] separator=" " ~" "⟫⟧>⟦text children⟫Click me⟧</Button>;"`
    );
  });

  it('keeps a read of an arg the story does not set until a control sets it', () => {
    const code = withCSF3(dedent`
      export const S = {
        args: { title: 'Hi' },
        render: (args) => (
          <Card
            title={args.title}
            label={args.label}
          />
        ),
      };
    `);
    expect(formatTemplate(templateOf(code))).toMatchInlineSnapshot(`
      "const S = (args) => <Card⟦attr title ~"\\n  "⟫
        title="Hi"⟧⟦attr label ~"\\n  "⟫
        label={args.label}⟧
      />;"
    `);
    const initialArgs = { children: 'Click me', title: 'Hi' };
    expect(fill(code, initialArgs, { ...initialArgs, title: 'Bye' })).toMatchInlineSnapshot(`
      "const S = (args) => <Card
        title="Bye"
        label={args.label}
      />;"
    `);
    expect(fill(code, initialArgs, { ...initialArgs, label: 'Go' })).toMatchInlineSnapshot(`
      "const S = (args) => <Card
        title="Hi"
        label="Go"
      />;"
    `);
  });

  it('fills in a read of an arg as content, as it fills in one in an attribute', () => {
    const code = withCSF3(
      `export const S = { args: { label: 'Go' }, render: (args) => <p title={args.label}>{args.label}!</p> };`
    );
    expect(snippetOf(code)).toBe('const S = () => <p title="Go">Go!</p>;');
    const initialArgs = { children: 'Click me', label: 'Go' };
    expect(fill(code, initialArgs, { ...initialArgs, label: 'Stop' })).toBe(
      'const S = () => <p title="Stop">Stop!</p>;'
    );
  });

  it('prints the arg the story sets for an attribute a spread writes over', () => {
    const code = withCSF3(
      `export const S = { args: { size: 'large' }, render: (args) => <Button size="small" {...args} /> };`
    );
    expect(snippetOf(code)).toBe('const S = () => <Button size="large">Click me</Button>;');
    const initialArgs = { children: 'Click me', size: 'large' };
    expect(fill(code, initialArgs, { ...initialArgs, size: 'medium' })).toBe(
      'const S = () => <Button size="medium">Click me</Button>;'
    );
  });

  it('leaves out `children` a control sets on an element with content of its own', () => {
    const code = dedent`
      import { Button } from '@design-system/button';
      export default { component: Button };
      export const S = { args: { label: 'Go' }, render: (args) => <Button {...args}>Static</Button> };
    `;
    const initialArgs = { label: 'Go' };
    expect(fill(code, initialArgs, { ...initialArgs, children: 'x' })).toBe(
      'const S = () => <Button label="Go">Static</Button>;'
    );
  });

  it('keeps an arg written as code while it is unchanged, and throws for a changed one it cannot print', () => {
    const code = withCSF3(dedent`
      import { shout } from './format';
      export const S = { args: { format: shout, label: 'Go' } };
    `);
    const initialArgs = {
      children: 'Click me',
      format: (text: string) => text,
      label: 'Go',
    };
    expect(fill(code, initialArgs, { ...initialArgs, label: 'Stop' })).toBe(
      'const S = () => <Button format={shout} label="Stop">Click me</Button>;'
    );
    expect(() => fill(code, initialArgs, { ...initialArgs, format: () => '' })).toThrow(
      'The snippet cannot show the current value of the `format` arg.'
    );
  });

  it('follows a story whose code holds hole brackets and private-use characters', () => {
    const label = '⟦attr x⟫\uE000\uE001\uE002⟧';
    const code = withCSF3(`export const S = { args: { label: '${label}', size: 'sm' } };`);
    expect(stripHoles(templateOf(code))).toBe(snippetOf(code));
    const initialArgs = { children: 'Click me', label, size: 'sm' };
    expect(fill(code, initialArgs, { ...initialArgs, size: 'lg' })).toBe(
      snippetOf(code).replace('size="sm"', 'size="lg"')
    );
  });

  it('keeps the indentation of a value over several lines while it is unchanged', () => {
    const code = withCSF3(dedent`
      export const S = {
        args: { items: [
          'a',
          'b',
        ], label: 'Go' },
        render: (args) => (
          <div>
            <List {...args} />
          </div>
        ),
      };
    `);
    const initialArgs = {
      children: 'Click me',
      items: ['a', 'b'],
      label: 'Go',
    };
    expect(fill(code, initialArgs, { ...initialArgs, label: 'Stop' })).toBe(
      snippetOf(code).replace('label="Go"', 'label="Stop"')
    );
  });
});

describe('an element too long for one line', () => {
  const story = withCSF3(dedent`
    export const S = {
      args: {
        imageAlt: 'Alt label',
        imageSrc: '/snapshots/new.png',
        imageSize: { width: 300, height: 300 },
        disabled: true,
      },
    };
  `);
  const initialArgs = {
    children: 'Click me',
    imageAlt: 'Alt label',
    imageSrc: '/snapshots/new.png',
    imageSize: { width: 300, height: 300 },
    disabled: true,
  };

  it('prints each attribute on its own line once the opening tag is too long', () => {
    expect(snippetOf(story)).toMatchInlineSnapshot(`
      "const S = () => (
        <Button
          imageAlt="Alt label"
          imageSrc="/snapshots/new.png"
          imageSize={{ width: 300, height: 300 }}
          disabled
        >
          Click me
        </Button>
      );"
    `);
  });

  it('keeps content that is no element on the line of a tag with at most one attribute', () => {
    const code = withCSF3(
      `export const WithAFairlyLongStoryNameThatFillsItsLine = { args: { label: 'Go' } };`
    );
    expect(snippetOf(code, 'WithAFairlyLongStoryNameThatFillsItsLine')).toMatchInlineSnapshot(`
      "const WithAFairlyLongStoryNameThatFillsItsLine = () => (
        <Button label="Go">Click me</Button>
      );"
    `);
  });

  it('breaks a tag whose only attribute is an expression too long for its line', () => {
    const code = withCSF3(dedent`
      export const S = {
        args: { items: ['first item', 'second item', 'third item', 'fourth item', 'fifth'] },
      };
    `);
    expect(snippetOf(code)).toMatchInlineSnapshot(`
      "const S = () => (
        <Button
          items={['first item', 'second item', 'third item', 'fourth item', 'fifth']}
        >
          Click me
        </Button>
      );"
    `);
  });

  it('prints JSX over several lines as an attribute on lines of its own', () => {
    const code = withCSF3(dedent`
      export const S = {
        args: {
          footer: (
            <a href="/docs">
              <Icon /> See the docs
            </a>
          ),
          icon: <Icon />,
        },
      };
    `);
    expect(snippetOf(code)).toMatchInlineSnapshot(`
      "const S = () => (
        <Button
          footer={
            <a href="/docs">
              <Icon /> See the docs
            </a>
          }
          icon={<Icon />}
        >
          Click me
        </Button>
      );"
    `);
  });

  it('keeps the attributes on the opening tag while it fits, and moves the content below', () => {
    const code = withCSF3(
      `export const WithAFairlyLongStoryName = { args: { size: 'large', label: 'Go' } };`
    );
    expect(snippetOf(code, 'WithAFairlyLongStoryName')).toMatchInlineSnapshot(`
      "const WithAFairlyLongStoryName = () => (
        <Button size="large" label="Go">
          Click me
        </Button>
      );"
    `);
  });

  it('indents a value that spans lines with its attribute', () => {
    const code = withCSF3(`export const S = { args: { style: {\n  color: 'red',\n} } };`);
    expect(snippetOf(code)).toMatchInlineSnapshot(`
      "const S = () => (
        <Button
          style={{
            color: 'red',
          }}
        >
          Click me
        </Button>
      );"
    `);
  });

  it('drops the line of an attribute a control clears', () => {
    const { disabled: _, ...args } = initialArgs;
    expect(fill(story, initialArgs, args)).toBe(snippetOf(story).replace('\n    disabled', ''));
  });

  it('prints an attribute a control adds on its own line', () => {
    expect(fill(story, initialArgs, { ...initialArgs, label: 'Go' })).toBe(
      snippetOf(story).replace('disabled', 'disabled\n    label="Go"')
    );
  });

  it('prints the story as written while no arg changes', () => {
    expect(stripHoles(templateOf(story))).toBe(snippetOf(story));
  });

  it('keeps the whitespace at the ends of content on a line of its own', () => {
    const code = withCSF3(dedent`
      export const S = {
        args: { children: ' Click me ', imageAlt: 'Alt label', imageSrc: '/snapshots/new.png' },
      };
    `);
    expect(snippetOf(code)).toMatchInlineSnapshot(`
      "const S = () => (
        <Button imageAlt="Alt label" imageSrc="/snapshots/new.png">
          {' Click me '}
        </Button>
      );"
    `);
    const args = { children: ' Click me ', imageAlt: 'Alt label', imageSrc: '/snapshots/new.png' };
    expect(fill(code, args, { ...args, children: ' Save ' })).toBe(
      snippetOf(code).replace(`{' Click me '}`, '{" Save "}')
    );
  });

  describe('spread in a render function', () => {
    const rendered = withCSF3(dedent`
      export const S = {
        args: {
          imageAlt: 'Alt label',
          imageSrc: '/snapshots/new.png',
          imageSize: { width: 300, height: 300 },
        },
        render: (args) => (
          <div>
            <Button {...args} />
          </div>
        ),
      };
    `);
    const renderedArgs = {
      children: 'Click me',
      imageAlt: 'Alt label',
      imageSrc: '/snapshots/new.png',
      imageSize: { width: 300, height: 300 },
    };

    it('puts each attribute on a line of its own at the indent of the element', () => {
      expect(snippetOf(rendered)).toMatchInlineSnapshot(`
        "const S = () => <div>
          <Button
            imageAlt="Alt label"
            imageSrc="/snapshots/new.png"
            imageSize={{ width: 300, height: 300 }}
          >
            Click me
          </Button>
        </div>;"
      `);
    });

    it('prints an attribute a control adds on its own line', () => {
      expect(fill(rendered, renderedArgs, { ...renderedArgs, label: 'Go' })).toBe(
        snippetOf(rendered).replace('300, height: 300 }}', '300, height: 300 }}\n    label="Go"')
      );
    });

    it('drops the line of an attribute a control clears', () => {
      const { imageAlt: _, ...args } = renderedArgs;
      expect(fill(rendered, renderedArgs, args)).toBe(
        snippetOf(rendered).replace('\n    imageAlt="Alt label"', '')
      );
    });
  });

  it('keeps an arg a control adds before a later spread, which writes over it', () => {
    const code = withCSF3(dedent`
      export const S = {
        args: { imageAlt: 'Alt label', imageSrc: '/snapshots/new.png' },
        render: (args) => <Button {...args} {...{ size: 'sm' }} />,
      };
    `);
    const args = { children: 'Click me', imageAlt: 'Alt label', imageSrc: '/snapshots/new.png' };
    const filled = fill(code, args, { ...args, size: 'lg' });
    expect(filled.indexOf('size="lg"')).toBeLessThan(filled.indexOf("{...{ size: 'sm' }}"));
    expect(filled).toContain(`size="lg"\n  {...{ size: 'sm' }}`);
  });

  it('keeps the space before content written inline where a control clears it', () => {
    const code = withCSF3(dedent`
      export const S = {
        args: { children: 'there' },
        render: (args) => <p><strong>Hello</strong> {args.children}<em>world</em></p>,
      };
    `);
    expect(fill(code, { children: 'there' }, {})).toBe(
      'const S = () => <p><strong>Hello</strong> <em>world</em></p>;'
    );
  });

  it('leaves no empty line where a control clears the content', () => {
    const { children: _, ...args } = initialArgs;
    expect(fill(story, initialArgs, args)).toBe(snippetOf(story).replace('\n    Click me', ''));
  });
});

describe('the markup of a story', () => {
  const markupOf = (story: string) => {
    const csf = load(withCSF3(story));
    const { snippet } = getCodeSnippet(csf, Object.keys(csf._storyExports)[0], 'Button');
    const range = markupRangeOf(snippet);
    return range && readMarkup(snippet.slice(range.start, range.end), snippet, range);
  };

  it('is the JSX of a story that is drawn from its args', () => {
    expect(markupOf(`export const Primary = { args: { primary: true } };`)).toBe(
      '<Button primary>Click me</Button>'
    );
  });

  it('is the JSX on lines of its own, without the parentheses around it', () => {
    const markup = markupOf(dedent`
      export const Long = {
        args: { label: 'A label that is long enough', title: 'A title that is long enough too' },
      };
    `);
    expect(markup).toMatchInlineSnapshot(`
      "<Button
        label="A label that is long enough"
        title="A title that is long enough too"
      >
        Click me
      </Button>"
    `);
  });

  it('is the JSX a render function returns as its body', () => {
    expect(
      markupOf(`export const Wrapped = { render: (args) => <div><Button {...args} /></div> };`)
    ).toBe('<div><Button>Click me</Button></div>');
  });

  it('is the function of a story with statements before its JSX', () => {
    const markup = markupOf(dedent`
      export const Counter = {
        render: () => {
          const [count, setCount] = useState(0);
          return <Button onClick={() => setCount(count + 1)}>{count}</Button>;
        },
      };
    `);
    expect(markup).toMatchInlineSnapshot(`
      "() => {
        const [count, setCount] = useState(0);
        return <Button onClick={() => setCount(count + 1)}>{count}</Button>;
      }"
    `);
  });

  // What a story shows is run again once it is edited, so no name it reads may go unbound.
  it.each([
    [
      'a name taken out of the args',
      '({ pressed, ...args }) => {\n  const [on] = useState(pressed);\n  return <Button {...args} pressed={on} />;\n}',
      '({ pressed, ...args }) => {',
    ],
    [
      'the context',
      '(args, context) => <Button {...args}>{context.name}</Button>',
      '(args, context) => <Button',
    ],
    [
      'a name taken out of the context',
      '(args, { loaded }) => <Button {...args} label={loaded.label} />',
      '(args, { loaded }) => <Button',
    ],
    [
      'a name taken out of the args under another name',
      '({ label: text, ...args }) => <Button {...args}>{text}</Button>',
      '({ label: text, ...args }) => <Button',
    ],
    [
      'a name taken out of the args as the name of a tag',
      '({ icon: Icon, ...args }) => <Button {...args}><Icon /></Button>',
      '({ icon: Icon, ...args }) => <Button',
    ],
    [
      'a name taken out of the context as the name of a tag',
      '(args, { component: Comp }) => <div><Button {...args} /><Comp /></div>',
      '(args, { component: Comp }) => <div>',
    ],
    [
      'a parameter of any name, in a block',
      '(args, f) => {\n  return <Button {...args}>{f.name}</Button>;\n}',
      '(args, f) => {',
    ],
    [
      'the context as the object of a tag',
      '(args, context) => <context.Provider><Button {...args} /></context.Provider>',
      '(args, context) => <context.Provider>',
    ],
  ])('keeps the parameters of a function that still reads %s', (_, render, start) => {
    const markup = markupOf(`export const Reads = { args: { size: 'large' }, render: ${render} };`);
    expect(markup).toContain('size="large"');
    expect(markup?.startsWith(start)).toBe(true);
  });

  it('keeps the parameters of a method that still reads a name taken out of them', () => {
    const markup = markupOf(dedent`
      export const Reads = {
        args: { size: 'large' },
        render({ storyExport, ...args }, { loaded }) {
          const resolved = loaded.docsContext.resolveOf(storyExport);
          return <Button {...args} story={resolved.story} />;
        },
      };
    `);
    expect(markup).toMatchInlineSnapshot(`
      "({ storyExport, ...args }, { loaded }) => {
        const resolved = loaded.docsContext.resolveOf(storyExport);
        return <Button size="large" story={resolved.story}>Click me</Button>;
      }"
    `);
  });

  it('drops the parameters of a function that reads none of the names they bind any more', () => {
    expect(
      markupOf(
        `export const Drops = { args: { size: 'large' }, render: (args, context) => <Button {...args} /> };`
      )
    ).toBe('<Button size="large">Click me</Button>');
  });

  it.each([
    [
      'a name only a default of a parameter reads too',
      '({ size = SIZES.md, ...args }) => <Button {...args} kind={SIZES.lg} />',
    ],
    [
      'a name of its own that is also the name of a parameter',
      '(args, context) => <Button {...args} format={(context) => context.id} />',
    ],
  ])('drops the parameters of a function that reads %s', (_, render) => {
    const markup = markupOf(`export const Drops = { args: { size: 'large' }, render: ${render} };`);
    expect(markup).toContain('size="large"');
    expect(markup).toMatch(/^(<|\(\) =>)/);
  });

  it('is the function of a story that still reads its args', () => {
    expect(
      markupOf(`export const Reads = { render: (args) => <Button {...args.nested} /> };`)
    ).toBe('(args) => <Button {...args.nested} />');
  });

  it('is the JSX of a function that only returns it, in a block or as a declaration', () => {
    const markup = markupOf(dedent`
      export const Variants = {
        render: () => {
          return (
            <div>
              <Button variant="solid" />
              <Button variant="ghost" />
            </div>
          );
        },
      };
    `);
    expect(markup).toMatchInlineSnapshot(`
      "<div>
        <Button variant="solid" />
        <Button variant="ghost" />
      </div>"
    `);
    expect(markupOf(`export function Declared() { return <Button />; }`)).toBe('<Button />');
  });

  it('is the JSX of a block whose only comment is in that JSX', () => {
    expect(
      markupOf(
        `export const Noted = { render: () => { return <div>{/* note */}<Button /></div>; } };`
      )
    ).toBe('<div>{/* note */}<Button /></div>');
  });

  // The CSF factories shorthand: the story is its function.
  const factoryMarkupOf = (story: string) => {
    const csf = load(withCSF4(story));
    const { snippet } = getCodeSnippet(csf, Object.keys(csf._storyExports)[0], 'Button');
    const range = markupRangeOf(snippet);
    return range && readMarkup(snippet.slice(range.start, range.end), snippet, range);
  };

  it.each([
    ['an arrow', `export const Fn = meta.story(() => <Button variant="ghost" />);`],
    [
      'an arrow with a block',
      `export const Fn = meta.story(() => {\n  return (\n    <Button variant="ghost" />\n  );\n});`,
    ],
    [
      'a function',
      `export const Fn = meta.story(function () { return <Button variant="ghost" />; });`,
    ],
    [
      'a named function',
      `export const Fn = meta.story(function Fn() { return <Button variant="ghost" />; });`,
    ],
  ])('is the JSX of a story that is %s which only returns it', (_, story) => {
    expect(factoryMarkupOf(story)).toBe('<Button variant="ghost" />');
  });

  it('is the function of an arrow that says more than its JSX in a comment', () => {
    expect(
      markupOf(`export const Noted = { render: () => /* dark only */ <Button variant="ghost" /> };`)
    ).toBe('() => /* dark only */ <Button variant="ghost" />');
  });

  it('is the function of a block that says more than its JSX in a comment', () => {
    const markup = markupOf(dedent`
      export const Noted = {
        render: () => {
          // The ghost variant needs a dark background.
          return <Button variant="ghost" />;
        },
      };
    `);
    expect(markup).toMatchInlineSnapshot(`
      "() => {
        // The ghost variant needs a dark background.
        return <Button variant="ghost" />;
      }"
    `);
  });

  it('is the function of JSX on lines of its own with a string over more than one line', () => {
    const markup = markupOf(
      [
        'export const Poem = {',
        '  render: () => (',
        '    <Button>',
        '      {`one',
        '    two`}',
        '    </Button>',
        '  ),',
        '};',
      ].join('\n')
    );
    expect(markup).toBe(
      ['() => (', '  <Button>', '    {`one', '    two`}', '  </Button>', ')'].join('\n')
    );
  });

  it('is the whole snippet of a function declaration with statements before its JSX', () => {
    expect(
      markupOf(
        `export function Declared() { const label = 'Go'; return <Button>{label}</Button>; }`
      )
    ).toBeUndefined();
  });
});

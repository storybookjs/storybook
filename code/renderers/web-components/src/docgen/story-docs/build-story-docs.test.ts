import type { Args, IndexEntry } from 'storybook/internal/types';

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import type { WebComponentsDocgenPayload } from '../component-docgen/build-docgen.ts';
import { mapArgTypes } from '../component-docgen/arg-types/map-arg-types.ts';
import type {
  ManifestClassField,
  ManifestDeclaration,
} from '../component-docgen/manifest/types.ts';
import {
  type SnippetTemplate,
  argChanges,
  fillTemplate,
  stripHoles,
} from 'storybook/internal/docs-tools';

import { printHole } from '../../docs/print-hole.ts';
import type { HtmlSnippetTemplate } from '../../snippet-holes.ts';
import { buildStoryDocsPayload, type BuildStoryDocsContext } from './build-story-docs.ts';

const declaration = {
  kind: 'class',
  name: 'TestElement',
  customElement: true,
  tagName: 'test-element',
  attributes: [
    { name: 'label', fieldName: 'label' },
    { name: 'count', fieldName: 'count' },
    { name: 'disabled', fieldName: 'disabled' },
    { name: 'active', fieldName: 'active' },
    { name: 'is-open', fieldName: 'isOpen' },
    { name: 'variant' },
    { name: 'heading', fieldName: 'heading' },
  ],
  members: [
    { kind: 'field', name: 'label', attribute: 'label' } as ManifestClassField & {
      attribute: string;
    },
    { kind: 'field', name: 'count', attribute: 'count' } as ManifestClassField & {
      attribute: string;
    },
    { kind: 'field', name: 'disabled', attribute: 'disabled' } as ManifestClassField & {
      attribute: string;
    },
    {
      kind: 'field',
      name: 'active',
      attribute: 'active',
      default: 'true',
    } as ManifestClassField & {
      attribute: string;
    },
    { kind: 'field', name: 'isOpen', attribute: 'is-open' } as ManifestClassField & {
      attribute: string;
    },
    { kind: 'field', name: 'heading', attribute: 'heading' } as ManifestClassField & {
      attribute: string;
    },
    { kind: 'field', name: 'items' },
    { kind: 'method', name: 'refresh' },
  ],
  events: [{ name: 'shape-change', type: { text: 'CustomEvent' } }],
  slots: [{ name: '' }, { name: 'actions' }],
  cssParts: [{ name: 'panel' }],
  cssStates: [{ name: 'active' }],
  cssProperties: [{ name: '--accent' }],
} satisfies ManifestDeclaration;

const entry: IndexEntry = {
  id: 'example-test-element--primary',
  name: 'Primary',
  title: 'Example/TestElement',
  type: 'story',
  subtype: 'story',
  importPath: 'input.stories.ts',
};

const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

const payload = (extra: Partial<WebComponentsDocgenPayload> = {}): WebComponentsDocgenPayload => ({
  id: 'example-test-element',
  name: 'test-element',
  path: 'input.stories.ts',
  argTypes: mapArgTypes(declaration),
  jsDocTags: {},
  customElementsManifest: { manifestPath: 'custom-elements.json', declaration },
  ...extra,
});

const getDocgenPayload =
  (
    value: WebComponentsDocgenPayload | undefined = payload()
  ): BuildStoryDocsContext['getDocgenPayload'] =>
  async () =>
    value;

const writeFixture = (source: string, files: Record<string, string> = {}) => {
  const dir = mkdtempSync(join(tmpdir(), 'wc-story-docs-'));
  dirs.push(dir);
  const storyPath = join(dir, 'input.stories.ts');
  writeFileSync(storyPath, source);
  for (const [name, contents] of Object.entries(files)) {
    writeFileSync(join(dir, name), contents);
  }
  return { dir, storyPath };
};

const firstStory = async (
  source: string,
  options: {
    files?: Record<string, string>;
    docgen?: WebComponentsDocgenPayload | undefined;
  } = {}
) => {
  const { storyPath } = writeFixture(source, options.files);
  const result = await buildStoryDocsPayload(
    { entry: { ...entry, importPath: storyPath } },
    {
      getDocgenPayload: getDocgenPayload(options.docgen),
      resolvePath: (path) => path,
    }
  );
  expect(result).toBeDefined();
  // The template is next's snippet with holes; these cases are about the snippet.
  const { template: _template, ...story } = Object.values(result!.stories)[0];
  return story;
};

// The template of the first story, and its snippet.
const firstTemplate = async (source: string) => {
  const { storyPath } = writeFixture(source);
  const result = await buildStoryDocsPayload(
    { entry: { ...entry, importPath: storyPath } },
    { getDocgenPayload: getDocgenPayload(), resolvePath: (path) => path }
  );
  const { snippet, template, warning } = Object.values(result!.stories)[0];
  return { snippet, template, warning };
};

describe('buildStoryDocsPayload', () => {
  it.each([
    {
      name: 'args story',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element', args: { label: 'Meta' } };
        export const Primary = { args: { count: 2, disabled: true } };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: '<test-element label="Meta" count="2" disabled></test-element>',
      },
    },
    {
      name: 'authored code',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          parameters: { docs: { source: { code: '<test-element label="authored"></test-element>' } } },
          args: { label: 'Ignored' },
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: '<test-element label="authored"></test-element>',
      },
    },
    {
      name: 'authored null',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          parameters: { docs: { source: { code: null } } },
          args: { label: 'Ignored' },
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
      },
    },
    {
      name: 'render that reads no arg',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: { label: 'Fallback' },
          render: () => document.createElement('test-element'),
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: "document.createElement('test-element')",
      },
    },
    {
      name: 'story render template',
      source: `
        import { html } from 'lit';
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: { label: 'Template', count: 2 },
          render: (args) => html\`<test-element label=\${args.label} count=\${args.count}></test-element>\`,
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: "html`<test-element label=${'Template'} count=${2}></test-element>`",
      },
    },
    {
      name: 'story render block template aliases',
      source: `
        import { html } from 'lit';
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: { label: 'Aliased', count: 7, heading: 'Head' },
          render: (args) => {
            const { label, count: n } = args;
            const heading = args.heading;
            const tag = html\`<b>\${label}</b>\`;
            return html\`<test-element label=\${label} count=\${n} .heading=\${heading}>\${tag}</test-element>\`;
          },
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: `const Primary = () => {
  const { label, count: n } = { label: 'Aliased', count: 7, heading: 'Head' };
  const heading = 'Head';
  const tag = html\`<b>\${label}</b>\`;
  return html\`<test-element label=\${label} count=\${n} .heading=\${heading}>\${tag}</test-element>\`;
};`,
      },
    },
    {
      name: 'meta render fallback',
      source: `
        import { html } from 'lit';
        export default {
          title: 'Example/TestElement',
          component: 'test-element',
          render: (args) => html\`<test-element label=\${args.label}></test-element>\`,
        };
        export const Primary = { args: { label: 'Meta render' } };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: "html`<test-element label=${'Meta render'}></test-element>`",
      },
    },
    {
      name: 'story render unresolved does not fall back to meta render',
      source: `
        import { html } from 'lit';
        import { ImportedRender } from './shared-render';
        export default {
          title: 'Example/TestElement',
          component: 'test-element',
          render: (args) => html\`<test-element label="meta-\${args.label}"></test-element>\`,
        };
        export const Primary = { args: { label: 'Story' }, render: ImportedRender };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: '<test-element label="Story"></test-element>',
        warning: 'Incomplete snippet: `ImportedRender` could not be resolved statically.',
      },
      files: { 'shared-render.ts': `export const ImportedRender = () => null;` },
    },
    {
      name: 'csf2 function story',
      source: `
        import { html } from 'lit';
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = (args) => html\`<test-element label=\${args.label}></test-element>\`;
        Primary.args = { label: 'csf2' };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: "html`<test-element label=${'csf2'}></test-element>`",
      },
    },
    {
      name: 'render that reads some args',
      source: `
        import { html } from 'lit';
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: { label: 'Bound', count: 2 },
          render: (args) => html\`<test-element label=\${args.label}></test-element>\`,
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: "html`<test-element label=${'Bound'}></test-element>`",
      },
    },
    {
      name: 'call that reads an arg',
      source: `
        import { html } from 'lit';
        import { compute } from './compute';
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: { active: true },
          render: (args) => html\`<test-element class=\${compute(args.active)}></test-element>\`,
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: 'html`<test-element class=${compute(true)}></test-element>`',
      },
    },
    {
      name: 'args event row listener',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: { 'shape-change-event': (event) => event.preventDefault() },
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: `<test-element></test-element>
<script>
  {
    const host = document.currentScript.previousElementSibling;
    host.addEventListener('shape-change', (event) => event.preventDefault());
  }
</script>`,
      },
    },
    {
      name: 'keeps the lines and comments of a multi-line listener',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: {
            onShapeChange: (e) => {
              // log the event
              console.log(e);
            },
          },
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: `<test-element></test-element>
<script>
  {
    const host = document.currentScript.previousElementSibling;
    host.addEventListener('shape-change', (e) => {
      // log the event
      console.log(e);
    });
  }
</script>`,
      },
    },
    {
      name: 'indents a listener that does not end on a bracket from its first line',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: {
            onShapeChange: (e) =>
              console.log(e),
          },
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: `<test-element></test-element>
<script>
  {
    const host = document.currentScript.previousElementSibling;
    host.addEventListener('shape-change', (e) =>
      console.log(e));
  }
</script>`,
      },
    },
    {
      name: 'args on-convention listener',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: { onShapeChange: () => {} },
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: `<test-element></test-element>
<script>
  {
    const host = document.currentScript.previousElementSibling;
    host.addEventListener('shape-change', () => {});
  }
</script>`,
      },
    },
    {
      name: 'args duplicate event listeners',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: { 'shape-change-event': (event) => first(event), onShapeChange: (event) => second(event) },
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: `<test-element></test-element>
<script>
  {
    const host = document.currentScript.previousElementSibling;
    host.addEventListener('shape-change', (event) => first(event));
  }
</script>`,
      },
    },
    {
      name: 'args listener without matching event',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: { onUnknown: () => {} },
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: '<test-element></test-element>',
        warning: 'Incomplete snippet: listeners the HTML snippet cannot express: `onUnknown`.',
      },
    },
    {
      name: 'function arg in non-event argTypes row warns as listener',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: { label: () => 'x' },
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: '<test-element></test-element>',
        warning: 'Incomplete snippet: listeners the HTML snippet cannot express: `label`.',
      },
    },
    {
      name: 'uses the docgen declaration tag',
      source: `
        const Button = {};
        export default { title: 'Example/TestElement', component: Button };
        export const Primary = { args: { label: 'Meta' } };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: '<test-element label="Meta"></test-element>',
      },
    },
  ])('$name', async ({ source, expected, files }) => {
    await expect(firstStory(source, { files })).resolves.toEqual(expected);
  });

  it('records story-level errors', async () => {
    const story = await firstStory(`
      declare function makeStory(): unknown;
      export default { title: 'Example/TestElement', component: 'test-element' };
      export const Primary = makeStory();
    `);

    expect(story.id).toBe('example-testelement--primary');
    expect(story.name).toBe('Primary');
    expect(story.error?.name).toBe('SyntaxError');
    expect(story.error?.message).toContain(
      'Expected story to be csf factory, function or an object expression'
    );
  });

  it('resolves a spread from a sibling file', async () => {
    await expect(
      firstStory(
        `
          import { sharedArgs } from './shared-args';
          export default { title: 'Example/TestElement', component: 'test-element' };
          export const Primary = { args: { ...sharedArgs, count: 2 } };
        `,
        { files: { 'shared-args.ts': `export const sharedArgs = { label: 'Shared' };` } }
      )
    ).resolves.toEqual({
      id: 'example-testelement--primary',
      name: 'Primary',
      snippet: '<test-element label="Shared" count="2"></test-element>',
    });
  });

  it('classifies an imported property identifier without resolving the value', async () => {
    await expect(
      firstStory(
        `
          import { itemsFixture } from './shared-args';
          export default { title: 'Example/TestElement', component: 'test-element', args: { label: 'Meta' } };
          export const Primary = { args: { items: itemsFixture } };
        `,
        { files: { 'shared-args.ts': `export const itemsFixture = [{ name: 'Alpha' }];` } }
      )
    ).resolves.toEqual({
      id: 'example-testelement--primary',
      name: 'Primary',
      snippet: '<test-element label="Meta"></test-element>',
      warning: 'Incomplete snippet: properties without an attribute: `items`.',
    });
  });

  it('warns when an imported attribute identifier is unresolved', async () => {
    await expect(
      firstStory(
        `
          import { importedLabel } from './shared-args';
          export default { title: 'Example/TestElement', component: 'test-element' };
          export const Primary = { args: { label: importedLabel } };
        `,
        { files: { 'shared-args.ts': `export const importedLabel = 'From module';` } }
      )
    ).resolves.toEqual({
      id: 'example-testelement--primary',
      name: 'Primary',
      warning: 'No static snippet: `importedLabel` could not be resolved statically.',
    });
  });

  it('warns when no declaration is available', async () => {
    await expect(
      firstStory(
        `
          export default { title: 'Example/TestElement', component: 'test-element' };
          export const Primary = { args: { label: 'Missing' } };
        `,
        {
          docgen: payload({
            customElementsManifest: undefined,
            error: { name: 'tag-not-found', message: 'No declaration for "test-element".' },
          }),
        }
      )
    ).resolves.toEqual({
      id: 'example-testelement--primary',
      name: 'Primary',
      warning: 'No static snippet: No declaration for "test-element".',
    });
  });

  it.each([
    {
      name: 'no declaration',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const A = { parameters: { docs: { source: { code: '<p>authored</p>' } } } };
        export const B = { parameters: { docs: { source: { code: null } } }, args: { label: 'x' } };
      `,
      docgen: payload({
        customElementsManifest: undefined,
        error: { name: 'tag-not-found', message: 'No declaration for "test-element".' },
      }),
    },
    {
      name: 'no meta component',
      source: `
        export default { title: 'Example/TestElement' };
        export const A = { parameters: { docs: { source: { code: '<p>authored</p>' } } } };
        export const B = { parameters: { docs: { source: { code: null } } }, args: { label: 'x' } };
      `,
      docgen: undefined,
    },
  ])('uses authored source before falling back for $name', async ({ source, docgen }) => {
    const { storyPath } = writeFixture(source);
    const result = await buildStoryDocsPayload(
      { entry: { ...entry, importPath: storyPath } },
      {
        getDocgenPayload: getDocgenPayload(docgen),
        resolvePath: (path) => path,
      }
    );

    expect(Object.values(result!.stories).map(({ snippet, warning }) => ({ snippet, warning })))
      .toMatchInlineSnapshot(`
      [
        {
          "snippet": "<p>authored</p>",
          "warning": undefined,
        },
        {
          "snippet": undefined,
          "warning": undefined,
        },
      ]
    `);
  });

  it('warns when meta.component is missing', async () => {
    await expect(
      firstStory(
        `
          export default { title: 'Example/TestElement', render: (args) => \`<p>\${args.label}</p>\` };
          export const Primary = { args: { label: 'Page' } };
        `,
        { docgen: undefined }
      )
    ).resolves.toEqual({
      id: 'example-testelement--primary',
      name: 'Primary',
      warning: 'No static snippet: `meta.component` is not set.',
    });
  });

  it('uses the title segment as the payload name when meta.component is missing', async () => {
    const { storyPath } = writeFixture(`
      export default { title: 'Example/TestElement', render: (args) => \`<p>\${args.label}</p>\` };
      export const Primary = { args: { label: 'Page' } };
    `);

    await expect(
      buildStoryDocsPayload(
        { entry: { ...entry, importPath: storyPath } },
        {
          getDocgenPayload: getDocgenPayload(undefined),
          resolvePath: (path) => path,
        }
      )
    ).resolves.toMatchObject({ name: 'TestElement' });
  });

  it.each([
    {
      name: 'property true then attribute false',
      args: `{ isOpen: true, 'is-open': false }`,
      expected: '<test-element></test-element>',
    },
    {
      name: 'attribute false then property true',
      args: `{ 'is-open': false, isOpen: true }`,
      expected: '<test-element is-open></test-element>',
    },
    {
      name: 'property true then attribute string',
      args: `{ isOpen: true, 'is-open': 'later' }`,
      expected: '<test-element is-open="later"></test-element>',
    },
    {
      name: 'attribute string then property false',
      args: `{ 'is-open': 'earlier', isOpen: false }`,
      expected: '<test-element></test-element>',
    },
  ])('uses the last write for duplicate attributes: $name', async ({ args, expected }) => {
    const story = await firstStory(`
      export default { title: 'Example/TestElement', component: 'test-element' };
      export const Primary = { args: ${args} };
    `);

    expect(story.snippet).toBe(expected);
  });

  it.each([
    {
      name: 'field-backed empty string',
      args: `{ label: '' }`,
      expected: '<test-element label=""></test-element>',
    },
    {
      name: 'attribute-only empty string',
      args: `{ variant: '' }`,
      expected: '<test-element></test-element>',
    },
  ])(
    'prints empty strings according to their runtime binding: $name',
    async ({ args, expected }) => {
      const story = await firstStory(`
      export default { title: 'Example/TestElement', component: 'test-element' };
      export const Primary = { args: ${args} };
    `);

      expect(story.snippet).toBe(expected);
    }
  );

  it.each([
    {
      name: 'default true',
      args: `{ active: false }`,
      expected: {
        snippet: '<test-element></test-element>',
        warning: 'Incomplete snippet: false values that HTML cannot express: `active`.',
      },
    },
    {
      name: 'no true default',
      args: `{ disabled: false }`,
      expected: {
        snippet: '<test-element></test-element>',
        warning: undefined,
      },
    },
  ])(
    'warns only for false boolean args whose default is true: $name',
    async ({ args, expected }) => {
      const story = await firstStory(`
      export default { title: 'Example/TestElement', component: 'test-element' };
      export const Primary = { args: ${args} };
    `);

      expect({ snippet: story.snippet, warning: story.warning }).toEqual(expected);
    }
  );
});

describe('the template', () => {
  const fill = (template: SnippetTemplate | undefined, initialArgs: Args, changed: Args) =>
    fillTemplate(
      template as HtmlSnippetTemplate,
      argChanges({ initialArgs, unmappedArgs: { ...initialArgs, ...changed } }),
      printHole
    );

  it('wraps each value an arg prints in a hole, with one for each declared arg it leaves unset', async () => {
    const { snippet, template } = await firstTemplate(`
      export default { title: 'Example/TestElement', component: 'test-element', args: { label: 'Meta' } };
      export const Primary = { args: { count: 2, disabled: true, 'default-slot': 'Hi' } };
    `);
    expect(snippet).toBe('<test-element label="Meta" count="2" disabled>Hi</test-element>');
    expect(stripHoles(template!)).toBe(snippet);
    const initialArgs = { label: 'Meta', count: 2, disabled: true, 'default-slot': 'Hi' };
    expect(fill(template, initialArgs, { label: 'Changed', variant: 'primary', theme: 'x' })).toBe(
      '<test-element label="Changed" count="2" disabled variant="primary">Hi</test-element>'
    );
    expect(fill(template, initialArgs, { '--accent': 'red', 'panel-part': 'color: red' })).toBe(
      '<style>\n  test-element::part(panel) { color: red }\n</style>\n<test-element label="Meta" count="2" disabled style="--accent: red;">Hi</test-element>'
    );
  });

  it('shows an arg the server cannot read once a control changes it', async () => {
    const { snippet, template } = await firstTemplate(`
      export default { title: 'Example/TestElement', component: 'test-element' };
      export const Primary = { args: { label: makeLabel(), count: 2 } };
    `);
    expect(snippet).toBe('<test-element count="2"></test-element>');
    const initialArgs = { label: 'Made', count: 2 };
    expect(fill(template, initialArgs, {})).toBe(snippet);
    expect(fill(template, initialArgs, { label: 'Changed' })).toBe(
      '<test-element count="2" label="Changed"></test-element>'
    );
  });

  it('sets a property without an attribute a control changes in a script', async () => {
    const { snippet, template } = await firstTemplate(`
      export default { title: 'Example/TestElement', component: 'test-element' };
      export const Primary = { args: { label: 'Go', items: ['a'] } };
    `);
    expect(snippet).toBe('<test-element label="Go"></test-element>');
    expect(fill(template, { label: 'Go', items: ['a'] }, {})).toBe(snippet);
    expect(fill(template, { label: 'Go', items: ['a'] }, { items: ['a', '</script>'] })).toBe(
      [
        '<test-element label="Go"></test-element>',
        '<script>',
        "  document.querySelector('test-element').items = ['a', '<\\/script>'];",
        '</script>',
      ].join('\n')
    );
    expect(fill(template, { label: 'Go', items: ['a'] }, { items: undefined })).toBe(snippet);
  });

  it("prints the render's lit code with the args it reads filled in", async () => {
    const { snippet, template } = await firstTemplate(`
      import { html } from 'lit';
      import { classMap } from 'lit/directives/class-map.js';
      import { isLarge } from './sizes';
      export default { title: 'Example/TestElement', component: 'test-element' };
      export const Primary = {
        args: { label: 'Go', size: 'lg', items: [1], user: { name: 'Bob' }, open: true },
        render: ({ label, size, items, user, open }) => html\`<test-element
          label=\${label}
          title="Hi \${user.name}"
          class=\${classMap({ large: isLarge(size) })}
          .items=\${items}
          ?open=\${open}
        >\${label}: \${open ? 'open' : 'closed'}</test-element>\`,
      };
    `);
    expect(snippet).toBe(
      [
        'html`<test-element',
        "  label=${'Go'}",
        '  title="Hi ${({ name: \'Bob\' }).name}"',
        "  class=${classMap({ large: isLarge('lg') })}",
        '  .items=${[1]}',
        '  ?open=${true}',
        ">${'Go'}: ${true ? 'open' : 'closed'}</test-element>`",
      ].join('\n')
    );
    const initialArgs = { label: 'Go', size: 'lg', items: [1], user: { name: 'Bob' }, open: true };
    const changed = {
      label: 'a "b" `c`',
      size: 'sm',
      items: [1, 2],
      user: { name: '<Ann>' },
      open: false,
    };
    expect(fill(template, initialArgs, changed)).toBe(
      [
        'html`<test-element',
        '  label=${\'a "b" `c`\'}',
        '  title="Hi ${({ name: \'<Ann>\' }).name}"',
        "  class=${classMap({ large: isLarge('sm') })}",
        '  .items=${[1, 2]}',
        '  ?open=${false}',
        ">${'a \"b\" `c`'}: ${false ? 'open' : 'closed'}</test-element>`",
      ].join('\n')
    );
  });

  it('prints a block body as the story, and a string template with its text', async () => {
    const { snippet, template } = await firstTemplate(`
      export default { title: 'Example/TestElement', component: 'test-element' };
      export const Primary = {
        args: { label: 'Go' },
        render: (args) => {
          const label = args.label.toUpperCase();
          return \`<test-element label="\${args.label}">\${label}</test-element>\`;
        },
      };
    `);
    expect(snippet).toBe(
      [
        'const Primary = () => {',
        "  const label = ('Go').toUpperCase();",
        '  return `<test-element label="${\'Go\'}">${label}</test-element>`;',
        '};',
      ].join('\n')
    );
    expect(fill(template, { label: 'Go' }, { label: 'Stop' })).toBe(
      [
        'const Primary = () => {',
        "  const label = ('Stop').toUpperCase();",
        '  return `<test-element label="${\'Stop\'}">${label}</test-element>`;',
        '};',
      ].join('\n')
    );
  });

  it('cannot follow an undeclared arg whose key names a category', async () => {
    const { template } = await firstTemplate(`
      export default { title: 'Example/TestElement', component: 'test-element' };
      export const Primary = { args: { label: 'Go', '--undeclared': 'red' } };
    `);
    expect(() =>
      fill(template, { label: 'Go', '--undeclared': 'red' }, { '--undeclared': 'blue' })
    ).toThrow('The snippet cannot show the current value of the `--undeclared` arg.');
  });

  it('wraps a value an arrow returns or a minus reads in parentheses, so any value keeps its meaning', async () => {
    const { snippet, template } = await firstTemplate(`
      import { html } from 'lit';
      export default { title: 'Example/TestElement', component: 'test-element' };
      export const Primary = {
        args: { count: 2, config: null },
        render: (args) => html\`<test-element count=\${1-args.count} .get=\${() => args.config}></test-element>\`,
      };
    `);
    expect(snippet).toBe('html`<test-element count=${1-(2)} .get=${() => (null)}></test-element>`');
    expect(fill(template, { count: 2, config: null }, { count: -2, config: { a: 1 } })).toBe(
      'html`<test-element count=${1-(-2)} .get=${() => ({ a: 1 })}></test-element>`'
    );
  });

  it('prints the args the render reads as a whole, with no template to follow them', async () => {
    const { snippet, template } = await firstTemplate(`
      import { html } from 'lit';
      export default { title: 'Example/TestElement', component: 'test-element' };
      export const Primary = {
        args: { label: 'Go' },
        render: (args) => {
          const { label } = args;
          return html\`<test-element label=\${label}></test-element>\`;
        },
      };
    `);
    expect(snippet).toBe(
      [
        'const Primary = () => {',
        "  const { label } = { label: 'Go' };",
        '  return html`<test-element label=${label}></test-element>`;',
        '};',
      ].join('\n')
    );
    expect(template).toBeUndefined();
  });

  it('is not there where next prints no snippet', async () => {
    const { snippet, template } = await firstTemplate(`
      export default { title: 'Example/TestElement', component: 'test-element' };
      export const Primary = { args: { label: makeLabel() } };
    `);
    expect(snippet).toBeUndefined();
    expect(template).toBeUndefined();
  });
});

describe('args that read story-file constants', () => {
  it('prints the values args work out from the constants they read', async () => {
    const story = await firstStory(`
const lines = ['a', 'b', 'c'];
const heading = \`<\${lines.join('|')}>\`;
export default { component: 'test-element' };
export const Primary = { args: { heading, count: lines.length * 2, label: lines[0].toUpperCase() } };
`);
    expect(story).toMatchInlineSnapshot(`
      {
        "id": "example-testelement--primary",
        "name": "Primary",
        "snippet": "<test-element heading="&lt;a|b|c>" count="6" label="A"></test-element>",
      }
    `);
  });

  it('works out a value read through another constant', async () => {
    const story = await firstStory(`
const a = 'x';
const b = \`\${a}!\`;
export default { component: 'test-element' };
export const Primary = { args: { count: b.length } };
`);
    expect(story.snippet).toBe('<test-element count="2"></test-element>');
    expect(story.warning).toBeUndefined();
  });

  it('works out a long chain of constants once each', async () => {
    const chain = Array.from({ length: 40 }, (_, index) =>
      index === 0 ? "const s0 = 'ab';" : `const s${index} = s${index - 1} + s${index - 1}[0];`
    ).join('\n');
    const story = await firstStory(`
${chain}
export default { component: 'test-element' };
export const Primary = { args: { count: s39.length } };
`);
    expect(story.snippet).toBe('<test-element count="41"></test-element>');
  });

  it.each([
    ['(lines.length - 1) * 2', 'label="4"'],
    ['lines?.length', 'label="3"'],
    ['lines.length % 2', 'label="1"'],
    ['lines.length / 2', 'label="1.5"'],
    ['lines.length >= 3', 'label'],
    ['lines[0] === "a"', 'label'],
    ['lines.at(-1)', 'label="c"'],
    ['lines.join("").padStart(5, ".")', 'label="..abc"'],
    ['sizes.sm + lines.length', 'label="4"'],
  ])('works out %s', async (value, printed) => {
    const story = await firstStory(`
const lines = ['a', 'b', 'c'];
const sizes = { sm: 1 };
export default { component: 'test-element' };
export const Primary = { args: { label: ${value} } };
`);
    expect(story.snippet).toBe(`<test-element ${printed}></test-element>`);
    expect(story.warning).toBeUndefined();
  });

  it.each([
    'lines[5]',
    'sizes.lg',
    'lines.length.toFixed(1)',
    'lines + sizes',
    'lines.map(String)',
  ])('leaves out %s, which it cannot work out', async (value) => {
    const story = await firstStory(`
const lines = ['a', 'b', 'c'];
const sizes = { sm: 1 };
export default { component: 'test-element' };
export const Primary = { args: { label: ${value}, count: 2 } };
`);
    expect(story.snippet).toBe('<test-element count="2"></test-element>');
    expect(story.warning).toContain(value);
  });

  it('names no constant an arg without an attribute reads', async () => {
    const story = await firstStory(`
const lines = ['a', 'b'];
export default { component: 'test-element' };
export const Primary = { args: { items: lines.slice(1), count: 2 } };
`);
    expect(story.warning).toBe('Incomplete snippet: properties without an attribute: `items`.');
  });

  it('prints the values a render reads from constants', async () => {
    const story = await firstStory(`
import { html } from 'lit';
const lines = ['a', 'b', 'c'];
export default { component: 'test-element' };
export const Primary = {
  args: { count: lines.length },
  render: (args) => html\`<test-element count=\${args.count}></test-element>\`,
};
`);
    expect(story.snippet).toBe('html`<test-element count=${3}></test-element>`');
    expect(story.warning).toBeUndefined();
  });

  it('prints a render whose args include a method and a value it prints as written', async () => {
    const story = await firstStory(`
import { html } from 'lit';
export default { component: 'test-element' };
export const Primary = {
  args: { onClick() { console.log('('); }, label: format('a') },
  render: (args) => html\`<test-element label=\${args.label}></test-element>\`,
};
`);
    expect(story.snippet).toBe("html`<test-element label=${format('a')}></test-element>`");
  });

  it('works out a String.raw template that reads a constant', async () => {
    const story = await firstStory(`
const n = 2;
export default { component: 'test-element' };
export const Primary = { args: { label: String.raw\`\\d{\${n}}\` } };
`);
    expect(story.snippet).toBe('<test-element label="\\d{2}"></test-element>');
    expect(story.warning).toBeUndefined();
  });

  it('names no constant a listener only spells as a key or in a string', async () => {
    const story = await firstStory(`
const lines = ['a'];
export default { component: 'test-element' };
export const Primary = {
  args: { count: lines.length, onShapeChange: (event) => console.log({ lines: event.detail }, 'lines') },
};
`);
    expect(story.snippet).toContain('count="1"');
    expect(story.warning).toBeUndefined();
  });

  it('leaves out a number an array cannot print', async () => {
    const story = await firstStory(`
const done = 0;
const total = 0;
export default { component: 'test-element' };
export const Primary = { args: { label: [done / total, 1 / total], count: 2 } };
`);
    expect(story.snippet).toBe('<test-element count="2"></test-element>');
    expect(story.warning).toContain('done / total');
  });

  it('names a constant a render prints as written', async () => {
    const story = await firstStory(`
import { html } from 'lit';
const lines = ['a'];
lines.push('b');
export default { component: 'test-element' };
export const Primary = {
  args: { count: lines.length },
  render: (args) => html\`<test-element count=\${args.count}></test-element>\`,
};
`);
    expect(story.snippet).toBe('html`<test-element count=${lines.length}></test-element>`');
    expect(story.warning).toContain('`lines`');
  });

  it('leaves out a value working it out throws for', async () => {
    const story = await firstStory(`
const lines = ['a'];
export default { component: 'test-element' };
export const Primary = { args: { label: lines[0].repeat(-1), count: 2 } };
`);
    expect(story.snippet).toBe('<test-element count="2"></test-element>');
    expect(story.warning).toContain('lines[0].repeat(-1)');
  });

  it('works out nothing for a value that reads no constant', async () => {
    const story = await firstStory(`
export default { component: 'test-element' };
export const Primary = { args: { label: 'Hi', count: 'abc'.length } };
`);
    expect(story.snippet).toBe('<test-element label="Hi"></test-element>');
    expect(story.warning).toContain("'abc'.length");
  });

  it('keeps naming a constant a printed listener reads', async () => {
    const story = await firstStory(`
const lines = ['a', 'b', 'c'];
export default { component: 'test-element' };
export const Primary = { args: { count: lines.length, onShapeChange: () => console.log(lines) } };
`);
    expect(story.snippet).toContain('count="3"');
    expect(story.warning).toContain('`lines`');
  });

  it('names an arg that reads a constant the story file changes', async () => {
    const story = await firstStory(`
const lines = ['a'];
lines.push('b');
export default { component: 'test-element' };
export const Primary = { args: { label: 'Hi', count: lines.length } };
`);
    expect(story).toMatchInlineSnapshot(`
      {
        "id": "example-testelement--primary",
        "name": "Primary",
        "snippet": "<test-element label="Hi"></test-element>",
        "warning": "Incomplete snippet: \`lines\`, \`lines.length\` could not be resolved statically.",
      }
    `);
  });
});

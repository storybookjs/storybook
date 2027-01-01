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
import type { CodeSnippetFormat } from '../../types.ts';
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
    { name: 'compact', type: { text: 'boolean' } },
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
    codeSnippetFormat?: BuildStoryDocsContext['codeSnippetFormat'];
  } = {}
) => {
  const { storyPath } = writeFixture(source, options.files);
  const result = await buildStoryDocsPayload(
    { entry: { ...entry, importPath: storyPath } },
    {
      getDocgenPayload: getDocgenPayload(options.docgen),
      resolvePath: (path) => path,
      codeSnippetFormat: options.codeSnippetFormat ?? 'lit',
    }
  );
  expect(result).toBeDefined();
  // The template is next's snippet with holes; these cases are about the snippet.
  const { template: _template, ...story } = Object.values(result!.stories)[0];
  return story;
};

// The template of the first story, and its snippet.
const firstTemplate = async (
  source: string,
  options: {
    docgen?: WebComponentsDocgenPayload;
    codeSnippetFormat?: BuildStoryDocsContext['codeSnippetFormat'];
  } = {}
) => {
  const { storyPath } = writeFixture(source);
  const result = await buildStoryDocsPayload(
    { entry: { ...entry, importPath: storyPath } },
    {
      getDocgenPayload: getDocgenPayload(options.docgen),
      resolvePath: (path) => path,
      codeSnippetFormat: options.codeSnippetFormat ?? 'lit',
    }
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
        snippet: 'html`<test-element label="Meta" count="2" disabled></test-element>`',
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
        snippet: 'html`<test-element label="Story"></test-element>`',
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
        snippet:
          'html`<test-element @shape-change=${(event) => event.preventDefault()}></test-element>`',
      },
    },
    {
      name: 'keeps the lines and comments of a multi-line listener',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: {
            'shape-change-event': (e) => {
              // log the event
              console.log(e);
            },
          },
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: `html\`<test-element
  @shape-change=\${(e) => {
    // log the event
    console.log(e);
  }}
></test-element>\``,
      },
    },
    {
      name: 'indents a listener that does not end on a bracket from its first line',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: {
            'shape-change-event': (e) =>
              console.log(e),
          },
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: `html\`<test-element
  @shape-change=\${(e) =>
    console.log(e)}
></test-element>\``,
      },
    },
    {
      name: "args on-convention key as a property, as Storybook's render sets it",
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: { onShapeChange: () => {} },
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: 'html`<test-element .onShapeChange=${() => {}}></test-element>`',
      },
    },
    {
      name: 'args event listener as its code',
      source: `
        import { fn } from 'storybook/test';
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: { 'shape-change-event': fn() },
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: 'html`<test-element @shape-change=${fn()}></test-element>`',
      },
    },
    {
      name: 'args event key listens, an on-convention key sets a property',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: { 'shape-change-event': (event) => first(event), onShapeChange: (event) => second(event) },
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: `html\`<test-element
  .onShapeChange=\${(event) => second(event)}
  @shape-change=\${(event) => first(event)}
></test-element>\``,
      },
    },
    {
      name: 'args function without a matching event as a property',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: { onUnknown: () => {} },
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: 'html`<test-element .onUnknown=${() => {}}></test-element>`',
      },
    },
    {
      name: 'args function a template cannot bind warns as listener',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: { 'on unknown': () => {} },
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: 'html`<test-element></test-element>`',
        warning: 'Incomplete snippet: functions a Lit template cannot bind: `on unknown`.',
      },
    },
    {
      name: 'function arg in non-event argTypes row as its property',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: { label: () => 'x' },
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: "html`<test-element .label=${() => 'x'}></test-element>`",
      },
    },
    {
      name: 'undeclared event key with code as a listener',
      source: `
        import { fn } from 'storybook/test';
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = { args: { 'click-event': fn(), 'blur-event': handler } };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: 'html`<test-element @click=${fn()} @blur=${handler}></test-element>`',
      },
    },
    {
      name: "event key set to a value binds nothing, as Storybook's render skips it",
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = { args: { label: 'Go', 'shape-change-event': null } };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: 'html`<test-element label="Go"></test-element>`',
      },
    },
    {
      name: 'object for an attribute without a field as its property',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = { args: { variant: { a: 1 } } };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: 'html`<test-element .variant=${{ a: 1 }}></test-element>`',
      },
    },
    {
      name: 'array literal holding code for an attribute without a field as its property',
      source: `
        import { extra } from './data';
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = { args: { variant: [{ a: 1 }, extra] } };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: 'html`<test-element .variant=${[{ a: 1 }, extra]}></test-element>`',
      },
    },
    {
      name: 'object for a field-backed attribute as its property',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = { args: { label: { text: 'Go' } } };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: "html`<test-element .label=${{ text: 'Go' }}></test-element>`",
      },
    },
    {
      name: 'code reading a story-file local keeps its warning',
      source: `
        const local = ['a'];
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = { args: { items: local.map((item) => item) } };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: 'html`<test-element .items=${local.map((item) => item)}></test-element>`',
        warning: 'Incomplete snippet: `local` could not be resolved statically.',
      },
    },
    {
      name: "undeclared arg as a property, as Storybook's render sets it",
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = { args: { config: { size: 2 } } };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: 'html`<test-element .config=${{ size: 2 }}></test-element>`',
      },
    },
    {
      name: 'slot the server cannot read, as written',
      source: `
        import { html } from 'lit';
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = { args: { 'default-slot': html\`<em>Hi</em>\` } };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet:
          "html`<test-element>${unsafeHTML(String(html`<em>Hi</em>` ?? ''))}</test-element>`",
      },
    },
    {
      name: 'slot code that is not a string, as text',
      source: `
        import { count } from './data';
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = { args: { 'default-slot': count } };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: "html`<test-element>${unsafeHTML(String(count ?? ''))}</test-element>`",
      },
    },
    {
      name: 'slot code `??` cannot follow, in parentheses',
      source: `
        import { a, b, c } from './data';
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = { args: { 'default-slot': a || b, 'actions-slot': a ? b : c } };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: `html\`<test-element>
  \${unsafeHTML(String((a || b) ?? ''))}
  <span slot="actions">\${unsafeHTML(String((a ? b : c) ?? ''))}</span>
</test-element>\``,
      },
    },
    {
      name: 'slot code with markup characters, as written',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: {
            'default-slot': count < 3 ? \`<a href=\${a ? b : c}>Docs</a>\` : 'b',
            'actions-slot': label + '  wide   gap',
          },
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: `html\`<test-element>
  \${unsafeHTML(count < 3 ? \`<a href=\${a ? b : c}>Docs</a>\` : 'b')}
  <span slot="actions">\${unsafeHTML(label + '  wide   gap')}</span>
</test-element>\``,
      },
    },
    {
      name: 'multi-line slot code indented in its named slot',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: {
            'actions-slot': [
              first,
              second,
            ].join(''),
          },
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: `html\`<test-element>
  <span slot="actions">
    \${unsafeHTML(String([
      first,
      second,
    ].join('') ?? ''))}
  </span>
</test-element>\``,
      },
    },
    {
      name: 'attribute-only boolean the server cannot read, as a boolean binding',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = { args: { compact: IS_COMPACT, variant: VARIANT } };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: 'html`<test-element ?compact=${IS_COMPACT} variant=${VARIANT}></test-element>`',
      },
    },
    {
      name: 'multi-line code, with its lines and comments',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = {
          args: {
            items: [
              makeItem(), // first
              makeItem(),
            ],
          },
        };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: `html\`<test-element
  .items=\${[
    makeItem(), // first
    makeItem(),
  ]}
></test-element>\``,
      },
    },
    {
      name: "null property, which Storybook's render skips",
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = { args: { label: 'Go', items: null } };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: 'html`<test-element label="Go"></test-element>`',
      },
    },
    {
      name: 'undeclared key that is no identifier',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = { args: { 'my prop': 1 } };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: 'html`<test-element></test-element>`',
        warning: 'Incomplete snippet: args not declared by `test-element`: `my prop`.',
      },
    },
    {
      name: 'property value holding the marker characters of other tools',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = { args: { items: ['\uF8FF Pay', '\uE000'] } };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: "html`<test-element .items=${['\uF8FF Pay', '\uE000']}></test-element>`",
      },
    },
    {
      name: 'value with template literal syntax, escaped',
      source: `
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = { args: { label: 'a \\\`b\\\` \\\${c}' } };
      `,
      expected: {
        id: 'example-testelement--primary',
        name: 'Primary',
        snippet: 'html`<test-element label="a \\`b\\` \\${c}"></test-element>`',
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
        snippet: 'html`<test-element label="Meta"></test-element>`',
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
      snippet: 'html`<test-element label="Shared" count="2"></test-element>`',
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
      snippet: 'html`<test-element label="Meta" .items=${itemsFixture}></test-element>`',
    });
  });

  it('binds an imported field-backed attribute identifier as its property', async () => {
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
      snippet: 'html`<test-element .label=${importedLabel}></test-element>`',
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
        codeSnippetFormat: 'lit',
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
          codeSnippetFormat: 'lit',
        }
      )
    ).resolves.toMatchObject({ name: 'TestElement' });
  });

  it.each([
    {
      name: 'property true then attribute false',
      args: `{ isOpen: true, 'is-open': false }`,
      expected: 'html`<test-element></test-element>`',
    },
    {
      name: 'attribute false then property true',
      args: `{ 'is-open': false, isOpen: true }`,
      expected: 'html`<test-element is-open></test-element>`',
    },
    {
      name: 'property true then attribute string',
      args: `{ isOpen: true, 'is-open': 'later' }`,
      expected: 'html`<test-element is-open="later"></test-element>`',
    },
    {
      name: 'attribute string then property false',
      args: `{ 'is-open': 'earlier', isOpen: false }`,
      expected: 'html`<test-element></test-element>`',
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
      expected: 'html`<test-element label=""></test-element>`',
    },
    {
      name: 'attribute-only empty string',
      args: `{ variant: '' }`,
      expected: 'html`<test-element></test-element>`',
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
        snippet: 'html`<test-element .active=${false}></test-element>`',
        warning: undefined,
      },
    },
    {
      name: 'an unset alias after an object',
      args: `{ isOpen: ['a'], 'is-open': null }`,
      expected: {
        snippet: "html`<test-element .isOpen=${['a']}></test-element>`",
        warning: undefined,
      },
    },
    {
      name: 'no true default',
      args: `{ disabled: false }`,
      expected: {
        snippet: 'html`<test-element></test-element>`',
        warning: undefined,
      },
    },
  ])(
    'sets false as a property only where a field defaults to true: $name',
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
    expect(snippet).toBe('html`<test-element label="Meta" count="2" disabled>Hi</test-element>`');
    expect(stripHoles(template!)).toBe(snippet);
    const initialArgs = { label: 'Meta', count: 2, disabled: true, 'default-slot': 'Hi' };
    expect(fill(template, initialArgs, { label: 'Changed', variant: 'primary', theme: 'x' })).toBe(
      'html`<test-element label="Changed" count="2" disabled variant="primary">Hi</test-element>`'
    );
    expect(fill(template, initialArgs, { '--accent': 'red', 'panel-part': 'color: red' })).toBe(
      'html`<style>\n  test-element::part(panel) { color: red }\n</style>\n<test-element label="Meta" count="2" disabled style="--accent: red;">Hi</test-element>`'
    );
    expect(fill(template, initialArgs, { label: 'a `b` ${c} \\d' })).toBe(
      'html`<test-element label="a \\`b\\` \\${c} \\\\d" count="2" disabled>Hi</test-element>`'
    );
  });

  it('binds an object for an attribute as an attribute once a control sets a string', async () => {
    const { snippet, template } = await firstTemplate(`
      export default { title: 'Example/TestElement', component: 'test-element' };
      export const Primary = { args: { variant: { a: 1 } } };
    `);
    expect(snippet).toBe('html`<test-element .variant=${{ a: 1 }}></test-element>`');
    expect(fill(template, { variant: { a: 1 } }, { variant: 'primary' })).toBe(
      'html`<test-element variant="primary"></test-element>`'
    );
  });

  it('sets false as a property once a control turns off a field that defaults to true', async () => {
    const { snippet, template } = await firstTemplate(`
      export default { title: 'Example/TestElement', component: 'test-element' };
      export const Primary = { args: { active: true } };
    `);
    expect(snippet).toBe('html`<test-element active></test-element>`');
    expect(fill(template, { active: true }, { active: false })).toBe(
      'html`<test-element .active=${false}></test-element>`'
    );
  });

  it('shows an arg the server cannot read once a control changes it', async () => {
    const { snippet, template } = await firstTemplate(`
      export default { title: 'Example/TestElement', component: 'test-element' };
      export const Primary = { args: { label: makeLabel(), count: 2 } };
    `);
    expect(snippet).toBe('html`<test-element .label=${makeLabel()} count="2"></test-element>`');
    const initialArgs = { label: 'Made', count: 2 };
    expect(fill(template, initialArgs, {})).toBe(snippet);
    expect(fill(template, initialArgs, { label: 'Changed' })).toBe(
      'html`<test-element label="Changed" count="2"></test-element>`'
    );
  });

  it.each([
    {
      format: 'lit',
      snippet: 'html`<test-element label="Go"></test-element>`',
      expected: 'html`<test-element label="Go" mode="dark"></test-element>`',
    },
    {
      format: 'html',
      snippet: '<test-element label="Go"></test-element>',
      expected: '<test-element label="Go" mode="dark"></test-element>',
    },
  ] satisfies { format: CodeSnippetFormat; snippet: string; expected: string }[])(
    '$format: follows an `-attr` key the render drops an object for once a control sets a string, and keeps it out of the `<script>`',
    async ({ format, snippet: expectedSnippet, expected }) => {
      const initialArgs = { 'mode-attr': { a: 1 }, label: 'Go' };
      const { snippet, template } = await firstTemplate(
        `
          export default { title: 'Example/TestElement', component: 'test-element' };
          export const Primary = { args: { 'mode-attr': { a: 1 }, label: 'Go' } };
        `,
        {
          codeSnippetFormat: format,
          docgen: payload({
            argTypes: mapArgTypes(shadowed),
            customElementsManifest: { manifestPath: 'custom-elements.json', declaration: shadowed },
          }),
        }
      );
      expect(snippet).toBe(expectedSnippet);
      expect(fill(template, initialArgs, { 'mode-attr': 'dark' })).toBe(expected);
      expect(fill(template, initialArgs, { 'mode-attr': { b: 2 } })).toBe(snippet);
      const scriptArgs = template!.flatMap((segment) =>
        typeof segment !== 'string' && segment.kind === 'script' ? (segment.args ?? []) : []
      );
      expect(scriptArgs).not.toContain('mode-attr');
    }
  );

  it('binds a property without an attribute, as JavaScript', async () => {
    const { snippet, template } = await firstTemplate(`
      export default { title: 'Example/TestElement', component: 'test-element' };
      export const Primary = { args: { label: 'Go', items: ['a'] } };
    `);
    expect(snippet).toBe('html`<test-element label="Go" .items=${[\'a\']}></test-element>`');
    expect(fill(template, { label: 'Go', items: ['a'] }, {})).toBe(snippet);
    expect(fill(template, { label: 'Go', items: ['a'] }, { items: ['a', '`b`'] })).toBe(
      "html`<test-element label=\"Go\" .items=${['a', '`b`']}></test-element>`"
    );
    expect(fill(template, { label: 'Go', items: ['a'] }, { items: undefined })).toBe(
      'html`<test-element label="Go"></test-element>`'
    );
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
      export const Primary = { args: { '--accent': makeColor() } };
    `);
    expect(snippet).toBeUndefined();
    expect(template).toBeUndefined();
  });
});

// `mode-attr` is the attribute `mode`, which the property `mode` shadows; `open-attr` likewise,
// with a property that defaults to `true`.
const shadowed = {
  ...declaration,
  attributes: [
    ...declaration.attributes,
    { name: 'mode', fieldName: 'defaultMode' },
    { name: 'open', fieldName: 'defaultOpen' },
  ],
  members: [
    ...declaration.members,
    { kind: 'field', name: 'mode' },
    { kind: 'field', name: 'defaultMode' },
    { kind: 'field', name: 'open', default: 'true' },
    { kind: 'field', name: 'defaultOpen' },
  ],
} satisfies ManifestDeclaration;

describe('a snippet in each format', () => {
  it.each([
    {
      name: 'attributes, and properties and listeners in a script',
      format: 'html',
      story:
        "args: { label: 'Go', items: ['a'], variant: { a: 1 }, 'shape-change-event': () => {} }",
      expected: {
        snippet: [
          '<test-element label="Go"></test-element>',
          '<script>',
          '  {',
          '    const host = document.currentScript.previousElementSibling;',
          "    host.items = ['a'];",
          '    host.variant = { a: 1 };',
          "    host.addEventListener('shape-change', () => {});",
          '  }',
          '</script>',
        ].join('\n'),
      },
    },
    {
      name: "an imported value on a field's attribute, set as its property",
      format: 'lit',
      story: 'args: { label: importedLabel, count: 2 }',
      expected: {
        snippet: 'html`<test-element .label=${importedLabel} count="2"></test-element>`',
      },
    },
    {
      name: "an imported value on a field's attribute, set as its property",
      format: 'html',
      story: 'args: { label: importedLabel, count: 2 }',
      expected: {
        snippet: [
          '<test-element count="2"></test-element>',
          '<script>',
          '  {',
          '    const host = document.currentScript.previousElementSibling;',
          '    host.label = importedLabel;',
          '  }',
          '</script>',
        ].join('\n'),
        warning: 'Snippet reads names from the story file: `importedLabel`.',
      },
    },
    {
      name: 'an imported value on a plain attribute, which html cannot print',
      format: 'lit',
      story: 'args: { variant: importedLabel, count: 2 }',
      expected: {
        snippet: 'html`<test-element variant=${importedLabel} count="2"></test-element>`',
      },
    },
    {
      name: 'an imported value on a plain attribute, which html cannot print',
      format: 'html',
      story: 'args: { variant: importedLabel, count: 2 }',
      expected: {
        snippet: '<test-element count="2"></test-element>',
        warning: 'Incomplete snippet: code an HTML attribute or slot cannot hold: `variant`.',
      },
    },
    {
      name: 'false on a field that defaults to true',
      format: 'lit',
      story: 'args: { active: false }',
      expected: { snippet: 'html`<test-element .active=${false}></test-element>`' },
    },
    {
      name: 'false on a field that defaults to true',
      format: 'html',
      story: 'args: { active: false }',
      expected: {
        snippet: [
          '<test-element></test-element>',
          '<script>',
          '  {',
          '    const host = document.currentScript.previousElementSibling;',
          '    host.active = false;',
          '  }',
          '</script>',
        ].join('\n'),
      },
    },
    {
      name: 'a null arg on an attribute another arg sets',
      format: 'lit',
      story: "args: { isOpen: ['a'], 'is-open': null }",
      expected: { snippet: "html`<test-element .isOpen=${['a']}></test-element>`" },
    },
    {
      name: 'a null arg on an attribute another arg sets',
      format: 'html',
      story: "args: { isOpen: ['a'], 'is-open': null }",
      expected: {
        snippet: [
          '<test-element></test-element>',
          '<script>',
          '  {',
          '    const host = document.currentScript.previousElementSibling;',
          "    host.isOpen = ['a'];",
          '  }',
          '</script>',
        ].join('\n'),
      },
    },
    {
      name: 'an imported value in a slot',
      format: 'lit',
      story: "args: { 'default-slot': importedLabel, count: 2 }",
      expected: {
        snippet: [
          'html`<test-element count="2">',
          "  ${unsafeHTML(String(importedLabel ?? ''))}",
          '</test-element>`',
        ].join('\n'),
      },
    },
    {
      name: 'an imported value in a slot',
      format: 'html',
      story: "args: { 'default-slot': importedLabel, count: 2 }",
      expected: {
        snippet: '<test-element count="2"></test-element>',
        warning: 'Incomplete snippet: code an HTML attribute or slot cannot hold: `default-slot`.',
      },
    },
    {
      name: 'an imported value on a property, printed as its code',
      format: 'html',
      story: 'args: { items: importedItems }',
      expected: {
        snippet: [
          '<test-element></test-element>',
          '<script>',
          '  {',
          '    const host = document.currentScript.previousElementSibling;',
          '    host.items = importedItems;',
          '  }',
          '</script>',
        ].join('\n'),
        warning: 'Snippet reads names from the story file: `importedItems`.',
      },
    },
    {
      name: '`false` on an `-attr` key whose property defaults to `true`, which sets no attribute',
      format: 'lit',
      story: "args: { 'open-attr': false, label: 'Go' }",
      expected: { snippet: 'html`<test-element label="Go"></test-element>`' },
    },
    {
      name: '`false` on an `-attr` key whose property defaults to `true`, which sets no attribute',
      format: 'html',
      story: "args: { 'open-attr': false, label: 'Go' }",
      expected: { snippet: '<test-element label="Go"></test-element>' },
    },
    {
      name: 'a closing style tag in a part rule',
      format: 'lit',
      story: `args: { 'panel-part': 'content: "</Style><script>x</script>"' }`,
      expected: {
        snippet: [
          'html`<style>',
          '  test-element::part(panel) { content: "<\\\\/Style><script>x</script>" }',
          '</style>',
          '<test-element></test-element>`',
        ].join('\n'),
      },
    },
    {
      name: 'a closing style tag in a part rule',
      format: 'html',
      story: `args: { 'panel-part': 'content: "</Style><script>x</script>"' }`,
      expected: {
        snippet: [
          '<style>',
          '  test-element::part(panel) { content: "<\\/Style><script>x</script>" }',
          '</style>',
          '<test-element></test-element>',
        ].join('\n'),
      },
    },
    {
      name: 'TypeScript code, printed as written',
      format: 'lit',
      story:
        "args: { 'shape-change-event': (event: Event) => {}, items: [importedItems as string] }",
      expected: {
        snippet: [
          'html`<test-element',
          '  .items=${[importedItems as string]}',
          '  @shape-change=${(event: Event) => {}}',
          '></test-element>`',
        ].join('\n'),
      },
    },
    {
      name: 'TypeScript code, which a `<script>` cannot run, after an outer `as` is stripped',
      format: 'html',
      story:
        "args: { 'shape-change-event': (event: Event) => {}, items: [importedItems as string], tags: importedItems as string[], onSelect: (value?) => {}, onPick: ({ a }?) => a, model: class { private x = 1 }, value: Array<string>('hello'), onOpen: () => a?.b?.(), label: 'Go' }",
      expected: {
        snippet: [
          '<test-element label="Go"></test-element>',
          '<script>',
          '  {',
          '    const host = document.currentScript.previousElementSibling;',
          '    host.tags = importedItems;',
          '    host.onOpen = () => a?.b?.();',
          '  }',
          '</script>',
        ].join('\n'),
        warning: [
          'Incomplete snippet: TypeScript a `<script>` cannot run: `shape-change-event`, `items`, `onSelect`, `onPick`, `model`, `value`.',
          'Snippet reads names from the story file: `importedItems`.',
        ].join('\n'),
      },
    },
    {
      name: 'TypeScript code on an arg that never reaches the `<script>`, which warns as JavaScript does',
      format: 'html',
      story: "args: { 'refresh-method': (value: string) => value, label: 'Go' }",
      expected: {
        snippet: '<test-element label="Go"></test-element>',
        warning: 'Incomplete snippet: functions HTML cannot bind: `refresh-method`.',
      },
    },
    {
      name: 'handlers that read a story-file name and a global, which only the first warns about',
      format: 'html',
      story:
        "args: { 'shape-change-event': () => importedItems, onOpen: () => window.alert('hi') }",
      expected: {
        snippet: [
          '<test-element></test-element>',
          '<script>',
          '  {',
          '    const host = document.currentScript.previousElementSibling;',
          "    host.onOpen = () => window.alert('hi');",
          "    host.addEventListener('shape-change', () => importedItems);",
          '  }',
          '</script>',
        ].join('\n'),
        warning: 'Snippet reads names from the story file: `importedItems`.',
      },
    },
    {
      name: 'code html cannot print as the only arg, which leaves the element',
      format: 'html',
      story: "args: { 'default-slot': importedLabel }",
      expected: {
        snippet: '<test-element></test-element>',
        warning: 'Incomplete snippet: code an HTML attribute or slot cannot hold: `default-slot`.',
      },
    },
    {
      name: 'an undeclared key the render sets as a property',
      format: 'lit',
      story: "args: { 'shape-change': () => {}, 'data-x': 1 }",
      expected: {
        snippet: 'html`<test-element></test-element>`',
        warning: [
          'Incomplete snippet: functions a Lit template cannot bind: `shape-change`.',
          'Incomplete snippet: args not declared by `test-element`: `data-x`.',
        ].join('\n'),
      },
    },
    {
      name: 'an undeclared key the render sets as a property',
      format: 'html',
      story: "args: { 'shape-change': () => {}, 'data-x': 1 }",
      expected: {
        snippet: [
          '<test-element></test-element>',
          '<script>',
          '  {',
          '    const host = document.currentScript.previousElementSibling;',
          "    host['shape-change'] = () => {};",
          "    host['data-x'] = 1;",
          '  }',
          '</script>',
        ].join('\n'),
      },
    },
    {
      name: 'a value that reads `host`, which names the element otherwise',
      format: 'html',
      story: 'args: { items: host }',
      expected: {
        snippet: [
          '<test-element></test-element>',
          '<script>',
          '  {',
          '    const host2 = document.currentScript.previousElementSibling;',
          '    host2.items = host;',
          '  }',
          '</script>',
        ].join('\n'),
        warning: 'Snippet reads names from the story file: `host`.',
      },
    },
    {
      name: 'a slot',
      format: 'html',
      story: "args: { 'default-slot': '<b>Body</b>' }",
      expected: { snippet: '<test-element>\n  <b>Body</b>\n</test-element>' },
    },
    {
      name: 'an unreadable render, as the element in the format',
      format: 'html',
      story: "args: { label: 'Go' }, render: importedRender",
      expected: {
        snippet: '<test-element label="Go"></test-element>',
        warning: 'Incomplete snippet: `importedRender` could not be resolved statically.',
      },
    },
    {
      name: 'an array literal with imported code on an attribute',
      format: 'lit',
      story: 'args: { variant: [{ a: 1 }, importedItems] }',
      expected: {
        snippet: 'html`<test-element .variant=${[{ a: 1 }, importedItems]}></test-element>`',
      },
    },
    {
      name: 'an array literal with imported code on an attribute',
      format: 'html',
      story: 'args: { variant: [{ a: 1 }, importedItems] }',
      expected: {
        snippet: [
          '<test-element></test-element>',
          '<script>',
          '  {',
          '    const host = document.currentScript.previousElementSibling;',
          '    host.variant = [{ a: 1 }, importedItems];',
          '  }',
          '</script>',
        ].join('\n'),
        warning: 'Snippet reads names from the story file: `importedItems`.',
      },
    },
    {
      name: 'module code, which a classic `<script>` cannot run',
      format: 'html',
      story:
        "args: { items: import.meta.url, tags: await Promise.resolve(['a']), value: await (load()), onOpen: async () => await 1 }",
      expected: {
        snippet: [
          '<test-element></test-element>',
          '<script>',
          '  {',
          '    const host = document.currentScript.previousElementSibling;',
          '    host.onOpen = async () => await 1;',
          '  }',
          '</script>',
        ].join('\n'),
        warning:
          'Incomplete snippet: module code a classic `<script>` cannot run: `items`, `tags`, `value`.',
      },
    },
    {
      name: 'a tagged template whose raw text holds `</script`, which escaping would change',
      format: 'html',
      story: 'args: { items: String.raw`</script>${1}`, tags: String.raw`</script>` }',
      expected: {
        snippet: [
          '<test-element></test-element>',
          '<script>',
          '  {',
          '    const host = document.currentScript.previousElementSibling;',
          "    host.tags = '\\x3C/script>';",
          '  }',
          '</script>',
        ].join('\n'),
        warning: 'Incomplete snippet: raw template text a `<script>` cannot hold: `items`.',
      },
    },
    {
      name: 'an object on an `-attr` key, which the render drops',
      format: 'lit',
      story: "args: { 'mode-attr': { a: 1 }, label: 'Go' }",
      expected: {
        snippet: 'html`<test-element label="Go"></test-element>`',
        warning: 'Incomplete snippet: objects an attribute cannot hold: `mode-attr`.',
      },
    },
    {
      name: 'an object on an `-attr` key, which the render drops',
      format: 'html',
      story: "args: { 'mode-attr': { a: 1 }, label: 'Go' }",
      expected: {
        snippet: '<test-element label="Go"></test-element>',
        warning: 'Incomplete snippet: objects an attribute cannot hold: `mode-attr`.',
      },
    },
  ] satisfies {
    name: string;
    format: CodeSnippetFormat;
    story: string;
    expected: { snippet?: string; warning?: string };
  }[])('$format: $name', async ({ format, story, expected }) => {
    const { snippet, warning } = await firstStory(
      `
        import { host, importedItems, importedLabel, importedRender } from './values';
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = { ${story} };
      `,
      {
        codeSnippetFormat: format,
        docgen: payload({
          argTypes: mapArgTypes(shadowed),
          customElementsManifest: { manifestPath: 'custom-elements.json', declaration: shadowed },
        }),
      }
    );
    expect({ snippet, warning }).toEqual({ warning: undefined, ...expected });
  });

  it.each([
    { format: 'lit', snippet: 'html`<test-element .data-attr=${{ a: 1 }}></test-element>`' },
    {
      format: 'html',
      snippet: [
        '<test-element></test-element>',
        '<script>',
        '  {',
        '    const host = document.currentScript.previousElementSibling;',
        "    host['data-attr'] = { a: 1 };",
        '  }',
        '</script>',
      ].join('\n'),
    },
  ] satisfies { format: CodeSnippetFormat; snippet: string }[])(
    '$format: an object on an `-attr` key that names a property, which the render sets',
    async ({ format, snippet }) => {
      const withField = {
        ...declaration,
        attributes: [...declaration.attributes, { name: 'data-attr', fieldName: 'data-attr' }],
        members: [...declaration.members, { kind: 'field', name: 'data-attr' }],
      } satisfies ManifestDeclaration;
      const story = await firstStory(
        `
          export default { title: 'Example/TestElement', component: 'test-element' };
          export const Primary = { args: { 'data-attr': { a: 1 } } };
        `,
        {
          codeSnippetFormat: format,
          docgen: payload({
            argTypes: mapArgTypes(withField),
            customElementsManifest: {
              manifestPath: 'custom-elements.json',
              declaration: withField,
            },
          }),
        }
      );
      expect({ snippet: story.snippet, warning: story.warning }).toEqual({
        snippet,
        warning: undefined,
      });
    }
  );

  it.each([
    { args: "{ 'shape-change-event': (event: Event) => local(event) }", key: 'shape-change-event' },
    { args: '{ items: [local!] }', key: 'items' },
  ])(
    'html: prints the element where TypeScript code is the only arg: $args',
    async ({ args, key }) => {
      const story = await firstStory(
        `
        const local = window.local;
        export default { title: 'Example/TestElement', component: 'test-element' };
        export const Primary = { args: ${args} };
      `,
        { codeSnippetFormat: 'html' }
      );
      expect(story.snippet).toBe('<test-element></test-element>');
      expect(story.warning).toBe(
        [
          `Incomplete snippet: TypeScript a \`<script>\` cannot run: \`${key}\`.`,
          'Incomplete snippet: `local` could not be resolved statically.',
        ].join('\n')
      );
    }
  );
});

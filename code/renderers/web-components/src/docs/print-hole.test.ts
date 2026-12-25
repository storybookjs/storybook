import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  UnprintableArgError,
  argChanges,
  fillTemplate,
  printValue,
} from 'storybook/internal/docs-tools';
import type { IndexEntry } from 'storybook/internal/types';

import type { WebComponentsDocgenPayload } from '../docgen/component-docgen/build-docgen.ts';
import { mapArgTypes } from '../docgen/component-docgen/arg-types/map-arg-types.ts';
import type {
  ManifestClassField,
  ManifestDeclaration,
} from '../docgen/component-docgen/manifest/types.ts';
import { buildStoryDocsPayload } from '../docgen/story-docs/build-story-docs.ts';

import type { HtmlHole, HtmlHolePlace, HtmlSnippetTemplate } from '../snippet-holes.ts';
import type { CodeSnippetFormat } from '../types.ts';
import { slotText } from '../snippet-values.ts';
import { printHole } from './print-hole.ts';

describe('a changed arg', () => {
  const values: unknown[] = [
    'Go',
    'say "hi" & <wave>',
    "it's",
    '  runs   of\n\twhitespace  ',
    'line\nbreak',
    '{x}',
    '',
    0,
    -1,
    1e3,
    1.5,
    true,
    false,
    null,
    undefined,
    [],
    ['a', null, 'b'],
    [1, [2]],
    {},
    { a: 1, b: 'x"y' },
    '<button>Go</button>',
    '<b>a</b><b>b</b>',
    '<img src="a.png">',
    'text <b>and</b> html',
  ];
  const unprintable: unknown[] = [() => {}, Symbol('s'), { ['_$litType$']: 1, strings: [] }];

  const holePlaces: HtmlHolePlace[] = [
    { kind: 'attr', name: 'label', mode: 'render' },
    { kind: 'attr', name: 'label', mode: 'field' },
    { kind: 'code' },
    { kind: 'css', property: '--accent' },
    { kind: 'cssattr', properties: [{ arg: 'v', property: '--accent' }] },
    { kind: 'slot', name: 'actions' },
    { kind: 'rule', selector: 'x-el::part(p)' },
    { kind: 'style', selector: 'x-el::part(p)' },
    { kind: 'prop', name: 'items' },
    { kind: 'guard' },
    { kind: 'attr', name: 'label', mode: 'render', language: 'html' },
    { kind: 'slot', name: 'actions', language: 'html' },
    { kind: 'script', properties: [{ arg: 'v', name: 'items' }], listeners: [], language: 'html' },
  ];

  // Each place a story prints an arg in, as the arg `x` (or the member `v` of it, where `member`),
  // and the values whose static snippet next prints there without laying the value out anew.
  const places: {
    name: string;
    story: string;
    values: (value: unknown) => boolean;
    member?: boolean;
  }[] = [
    { name: 'an attribute', story: '', values: () => true },
    {
      name: 'a css custom property',
      story: '',
      // A custom property a control clears leaves the `style` attribute empty.
      values: (value) => value !== '' && value !== null && value !== undefined,
    },
    {
      name: 'a lit binding',
      story: 'html`<test-element label=${args.x}></test-element>`',
      values: () => true,
    },
    {
      name: 'a quoted lit value',
      story: 'html`<test-element title="a ${args.x}"></test-element>`',
      values: () => true,
    },
    {
      name: 'lit text',
      story: 'html`<test-element>${args.x}</test-element>`',
      values: () => true,
    },
    {
      name: 'a member of an arg',
      story: 'html`<test-element label=${args.x.v}></test-element>`',
      member: true,
      values: () => true,
    },
    {
      name: 'a nested lit template',
      story: 'html`<test-element>${html`<b>${args.x}</b>`}</test-element>`',
      values: () => true,
    },
    {
      name: 'lit code',
      story:
        'html`<test-element .items=${args.x} class=${classMap({ on: args.x })}>${args.x ? "on" : "off"}</test-element>`',
      values: () => true,
    },
    {
      name: 'a named slot',
      story: '',
      // An empty slot changes the element's layout, which a template keeps from the story's args.
      values: (value) =>
        slotText(value) !== '' &&
        (/^<(\w+)>[^<]*<\/\1>$/.test(slotText(value)) || !/[<\s]/.test(slotText(value))),
    },
    {
      name: 'a string template',
      story: '`<test-element>${args.x}</test-element>`',
      values: () => true,
    },
    {
      name: 'a css part',
      story: '',
      // A rule a control clears leaves the `<style>` empty.
      values: (value) => value !== '' && value !== null && value !== undefined,
    },
    { name: 'a property', story: '', values: () => true },
  ];
  const argOf: Record<string, string> = {
    'an attribute': 'label',
    'a css custom property': '--accent',
    'a named slot': 'actions-slot',
    'a css part': 'panel-part',
  };

  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // The static snippet and the template of a story whose own arg is `value`, from the build.
  const build = async (
    place: (typeof places)[number],
    value: unknown,
    codeSnippetFormat: CodeSnippetFormat
  ) => {
    const arg = argOf[place.name] ?? 'x';
    const dir = mkdtempSync(join(tmpdir(), 'wc-fill-'));
    dirs.push(dir);
    const storyPath = join(dir, 'input.stories.ts');
    const own = place.member ? { v: value } : value;
    const literal = printValue(own, arg, { quote: "'" });
    writeFileSync(
      storyPath,
      [
        "import { html } from 'lit';",
        "import { classMap } from 'lit/directives/class-map.js';",
        "export default { title: 'Example/TestElement', component: 'test-element' };",
        `export const Primary = { args: { ${JSON.stringify(arg)}: ${literal} }${
          place.story ? `, render: (args) => ${place.story}` : ''
        } };`,
      ].join('\n')
    );
    const entry: IndexEntry = {
      id: 'example-testelement--primary',
      name: 'Primary',
      title: 'Example/TestElement',
      type: 'story',
      subtype: 'story',
      importPath: storyPath,
    };
    const payload = await buildStoryDocsPayload(
      { entry },
      { getDocgenPayload: async () => docgen, resolvePath: (path) => path, codeSnippetFormat }
    );
    return { arg, own, story: Object.values(payload!.stories)[0]! };
  };

  // A template is laid out for the story's own args; a changed value is printed in that layout. A
  // story written with a line break in a value breaks its start tag, which the seed's does not.
  it.each(
    places.flatMap((place) =>
      (place.story ? ['lit'] : ['lit', 'html']).map(
        (format) => [place.name, format as CodeSnippetFormat, place] as const
      )
    )
  )(
    'prints a value in %s as the static %s snippet of a story written with it',
    async (_name, format, place) => {
      const { own: seedArg, story: seed } = await build(place, 'Seed', format);
      const sameLayout = (value: unknown) => !(JSON.stringify(value) ?? '').includes('\\n');
      for (const value of values.filter(place.values).filter(sameLayout)) {
        const { arg, own, story } = await build(place, value, format);
        const filled = fillTemplate(
          seed.template as HtmlSnippetTemplate,
          argChanges({ initialArgs: { [arg]: seedArg }, unmappedArgs: { [arg]: own } }),
          printHole
        );
        expect(filled, JSON.stringify(value)).toBe(story.snippet);
      }
    }
  );

  it.each(holePlaces)('cannot print a function or lit value in a hole of %j', (place) => {
    for (const value of unprintable) {
      // A spread or `args` hole gets the args a control set.
      const changed = place.kind === 'cssattr' || place.kind === 'script' ? { v: value } : value;
      const hole = (
        place.kind === 'script' ? { ...place, args: ['v'] } : { ...place, arg: 'v' }
      ) as HtmlHole;
      expect(() => printHole(hole, changed)).toThrow(new UnprintableArgError('v'));
    }
  });

  it('prints the custom properties controls set in one `style` attribute', () => {
    const hole: HtmlHole = {
      kind: 'cssattr',
      spread: true,
      properties: [
        { arg: '--a', property: '--a' },
        { arg: 'b', property: '--b' },
      ],
    };
    expect(printHole(hole, { '--a': 'red', b: 1, other: 2 })).toBe('style="--a: red; --b: 1;"');
    expect(printHole(hole, { other: 2 })).toBe('');
  });

  it.each([
    {
      name: 'array',
      hole: { kind: 'prop', arg: 'items' },
      value: ["it's", 1],
      expected: ".items=${['it\\'s', 1]}",
    },
    {
      name: 'object, renamed',
      hole: { kind: 'prop', arg: 'v', name: 'config' },
      value: { b: true },
      expected: '.config=${{ b: true }}',
    },
    {
      name: 'backticks stay code',
      hole: { kind: 'prop', arg: 'v', name: 'label' },
      value: '`a`',
      expected: ".label=${'`a`'}",
    },
    { name: 'unset', hole: { kind: 'prop', arg: 'v' }, value: undefined, expected: '' },
    { name: 'null', hole: { kind: 'prop', arg: 'v' }, value: null, expected: '' },
    {
      name: 'object for a field-backed attribute',
      hole: { kind: 'attr', arg: 'isOpen', name: 'is-open', mode: 'field' },
      value: { a: 1 },
      expected: '.isOpen=${{ a: 1 }}',
    },
    {
      name: 'object for an attribute without a field',
      hole: { kind: 'attr', arg: 'variant', mode: 'render' },
      value: { a: 1 },
      expected: '.variant=${{ a: 1 }}',
    },
  ] satisfies { name: string; hole: HtmlHole; value: unknown; expected: string }[])(
    'binds a property a control set as JavaScript: $name',
    ({ hole, value, expected }) => {
      expect(printHole(hole, value)).toBe(expected);
    }
  );

  it.each([
    {
      hole: { kind: 'attr', arg: 'v', name: 'label', mode: 'render' },
      value: 'a `b` ${c} \\d',
      expected: 'label="a \\`b\\` \\${c} \\\\d"',
    },
    {
      hole: { kind: 'slot', arg: 'v', name: 'default' },
      value: '<b>`x`</b>',
      expected: '<b>\\`x\\`</b>',
    },
  ] satisfies { hole: HtmlHole; value: unknown; expected: string }[])(
    'escapes template literal syntax in the markup of a $hole.kind hole',
    ({ hole, value, expected }) => {
      expect(printHole(hole, value)).toBe(expected);
    }
  );

  it.each([
    { name: 'one element', value: '<b>A</b>', expected: '<b slot="actions">A</b>' },
    {
      name: 'sibling elements',
      value: '<b>A</b> <i>B</i>',
      expected: '<b slot="actions">A</b><i slot="actions">B</i>',
    },
    {
      name: 'text around an element',
      value: 'Hi <b>A</b>',
      expected: '<span slot="actions">Hi </span><b slot="actions">A</b>',
    },
    {
      name: 'an element with its own slot',
      value: '<b class="x" slot="menu">A</b>',
      expected: '<b class="x" slot="actions">A</b>',
    },
    {
      name: 'a void and a self-closing element',
      value: '<input value="a"><x-icon />',
      expected: '<input value="a" slot="actions"><x-icon slot="actions" />',
    },
    { name: 'a comment', value: '<!-- note --><b>A</b>', expected: '<b slot="actions">A</b>' },
    {
      name: 'nested elements',
      value: '<ul><li>A</li></ul>',
      expected: '<ul slot="actions"><li>A</li></ul>',
    },
  ])('slots each top-level node as Storybook does: $name', ({ value, expected }) => {
    expect(printHole({ kind: 'slot', arg: 'v', name: 'actions' }, value)).toBe(expected);
  });

  it.each([
    {
      name: 'a Lit object',
      hole: { kind: 'attr', arg: 'variant', mode: 'render' },
      expected: '.variant=${{ a: 1 }}',
    },
    {
      name: 'an html object, which the script sets',
      hole: { kind: 'attr', arg: 'variant', mode: 'render', language: 'html' },
      expected: '',
    },
    {
      name: 'a Lit object on an `-attr` key, which the render drops',
      hole: { kind: 'attr', arg: 'mode-attr', name: 'mode', mode: 'render', attrOnly: true },
      expected: '',
    },
    {
      name: 'a Lit object on an `-attr` key that names a property, which the render sets',
      hole: { kind: 'attr', arg: 'data-attr', mode: 'field' },
      expected: '.data-attr=${{ a: 1 }}',
    },
    {
      name: 'an html object on an `-attr` key, which the render drops',
      hole: {
        kind: 'attr',
        arg: 'mode-attr',
        name: 'mode',
        mode: 'render',
        attrOnly: true,
        language: 'html',
      },
      expected: '',
    },
  ] satisfies { name: string; hole: HtmlHole; expected: string }[])(
    'prints an object on an attribute as the render binds it: $name',
    ({ hole, expected }) => {
      expect(printHole(hole, { a: 1 })).toBe(expected);
    }
  );

  it.each([
    {
      name: 'Lit',
      hole: { kind: 'attr', arg: 'active', mode: 'field', trueDefault: true },
      expected: '.active=${false}',
    },
    {
      name: 'html, which the script sets',
      hole: { kind: 'attr', arg: 'active', mode: 'field', trueDefault: true, language: 'html' },
      expected: '',
    },
    {
      name: 'the html script',
      hole: {
        kind: 'script',
        args: ['active'],
        properties: [{ name: 'active', arg: 'active', attribute: 'object-or-false' }],
        listeners: [],
        language: 'html',
      },
      expected: [
        '<script>',
        '  {',
        '    const host = document.currentScript.previousElementSibling;',
        '    host.active = false;',
        '  }',
        '</script>',
      ].join('\n'),
    },
  ] satisfies { name: string; hole: HtmlHole; expected: string }[])(
    'prints false for a field that defaults to true as a property: $name',
    ({ hole, expected }) => {
      expect(printHole(hole, hole.kind === 'script' ? { active: false } : false)).toBe(expected);
    }
  );

  it.each([
    {
      hole: { kind: 'rule', arg: 'panel-part', selector: 'x::part(panel)', language: 'html' },
      expected: '  x::part(panel) { content: "<\\/STYLE>" }',
    },
    {
      hole: { kind: 'style', arg: 'panel-part', selector: 'x::part(panel)', language: 'html' },
      expected: '<style>\n  x::part(panel) { content: "<\\/STYLE>" }\n</style>\n',
    },
  ] satisfies { hole: HtmlHole; expected: string }[])(
    'escapes a closing style tag in a $hole.kind hole',
    ({ hole, expected }) => {
      expect(printHole(hole, 'content: "</STYLE>"')).toBe(expected);
    }
  );

  it('prints html markup unescaped', () => {
    expect(
      printHole(
        { kind: 'attr', arg: 'v', name: 'label', mode: 'render', language: 'html' },
        'a `b` ${c}'
      )
    ).toBe('label="a `b` ${c}"');
  });

  it.each([
    {
      name: 'a changed property, and one as the story sets it',
      changed: { items: ["it's", '</script>'] },
      expected: [
        '<script>',
        '  {',
        '    const host = document.currentScript.previousElementSibling;',
        "    host.items = ['it\\'s', '\\x3C/script>'];",
        "    host['data-x'] = 1;",
        "    host.addEventListener('click', go);",
        '  }',
        '</script>',
      ].join('\n'),
    },
    {
      name: 'an object on an attribute',
      changed: { items: null, variant: { a: 1 } },
      expected: [
        '<script>',
        '  {',
        '    const host = document.currentScript.previousElementSibling;',
        "    host['data-x'] = 1;",
        '    host.variant = { a: 1 };',
        "    host.addEventListener('click', go);",
        '  }',
        '</script>',
      ].join('\n'),
    },
  ] satisfies { name: string; changed: Record<string, unknown>; expected: string }[])(
    'prints the html `<script>`: $name',
    ({ changed, expected }) => {
      const hole: HtmlHole = {
        kind: 'script',
        args: ['items', 'variant'],
        properties: [
          { name: 'items', arg: 'items', code: "['a']" },
          { name: 'data-x', code: '1' },
          { name: 'variant', arg: 'variant', attribute: 'object' },
        ],
        listeners: [{ event: 'click', handler: 'go' }],
        language: 'html',
      };
      expect(printHole(hole, changed)).toBe(expected);
    }
  );

  it.each([
    {
      name: 'a value that reads `host` names the element otherwise',
      changed: { items: ['host'] },
      listeners: [{ event: 'click', handler: '() => host.go()' }],
      expected: [
        '<script>',
        '  {',
        '    const host2 = document.currentScript.previousElementSibling;',
        "    host2.items = ['host'];",
        "    host2.addEventListener('click', () => host.go());",
        '  }',
        '</script>',
      ].join('\n'),
    },
    {
      name: 'a closing script tag keeps its case',
      changed: { items: ['</SCRIPT><!--'] },
      listeners: [],
      expected: [
        '<script>',
        '  {',
        '    const host = document.currentScript.previousElementSibling;',
        "    host.items = ['\\x3C/SCRIPT>\\x3C!--'];",
        '  }',
        '</script>',
      ].join('\n'),
    },
  ])('prints the html `<script>` safely: $name', ({ changed, listeners, expected }) => {
    const hole: HtmlHole = {
      kind: 'script',
      args: ['items'],
      properties: [{ name: 'items', arg: 'items' }],
      listeners,
      language: 'html',
    };
    expect(printHole(hole, changed)).toBe(expected);
  });

  it('cannot print a Lit value nested in a property of the html `<script>`', () => {
    const hole: HtmlHole = {
      kind: 'script',
      args: ['items'],
      properties: [{ name: 'items', arg: 'items' }],
      listeners: [],
      language: 'html',
    };
    expect(() =>
      printHole(hole, { items: [{ _$litType$: 1, strings: ['<b>x</b>'], values: [] }] })
    ).toThrow(new UnprintableArgError('items'));
  });

  it.each([
    { name: 'a cleared property', changed: { items: undefined } },
    { name: 'and a string on an attribute', changed: { items: undefined, variant: 'b' } },
  ])('prints no `<script>` without a statement: $name', ({ changed }) => {
    const hole: HtmlHole = {
      kind: 'script',
      args: ['items', 'variant'],
      properties: [
        { name: 'items', arg: 'items', code: "['a']" },
        { name: 'variant', arg: 'variant', attribute: 'object' },
      ],
      listeners: [],
      language: 'html',
    };
    expect(printHole(hole, changed)).toBe('');
  });
});

const declaration = {
  kind: 'class',
  name: 'TestElement',
  customElement: true,
  tagName: 'test-element',
  attributes: [{ name: 'label', fieldName: 'label' }],
  members: [
    { kind: 'field', name: 'label', attribute: 'label' } as ManifestClassField & {
      attribute: string;
    },
  ],
  slots: [{ name: '' }, { name: 'actions' }],
  cssProperties: [{ name: '--accent' }],
  cssParts: [{ name: 'panel' }],
} satisfies ManifestDeclaration;

const docgen: WebComponentsDocgenPayload = {
  id: 'example-testelement',
  name: 'test-element',
  path: 'input.stories.ts',
  argTypes: mapArgTypes(declaration),
  jsDocTags: {},
  customElementsManifest: { manifestPath: 'custom-elements.json', declaration },
};

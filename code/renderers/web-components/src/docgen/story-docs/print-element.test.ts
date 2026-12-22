import { describe, expect, it } from 'vitest';

import { createHoleMarks, formatTemplate } from 'storybook/internal/docs-tools';

import type { HtmlHolePlace } from '../../snippet-holes.ts';

import type { ElementSnippet } from './print-element.ts';
import { HTML, LIT, printSnippet } from './print-element.ts';

type ElementSnippetFixture = Omit<ElementSnippet, 'listeners' | 'properties'> & {
  listeners?: ListenerFixture[];
  properties?: ElementSnippet['properties'];
};

type ListenerFixture = Omit<ElementSnippet['listeners'][number], 'tag'> & { tag?: string };

interface PrintCase {
  name: string;
  snippet: ElementSnippetFixture;
  assert: (value: string) => void;
}

const withDefaults = (snippet: ElementSnippetFixture): ElementSnippet => ({
  ...snippet,
  properties: snippet.properties ?? [],
  listeners: (snippet.listeners ?? []).map((listener) => ({
    ...listener,
    tag: listener.tag ?? snippet.tag,
  })),
});

describe('printSnippet with LIT', () => {
  const printCases: PrintCase[] = [
    {
      name: 'attributes only',
      snippet: {
        tag: 'demo-card',
        attributes: [{ name: 'label', value: 'Save & <go>' }],
        cssProperties: [],
        slots: [],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(
          `"html\`<demo-card label="Save &amp; &lt;go>"></demo-card>\`"`
        ),
    },
    {
      name: 'booleans',
      snippet: {
        tag: 'demo-card',
        attributes: [
          { name: 'disabled', value: true },
          { name: 'hidden', value: false },
          { name: 'empty', value: '' },
          { name: 'label', value: '', viaField: true },
        ],
        cssProperties: [],
        slots: [],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`"html\`<demo-card disabled label=""></demo-card>\`"`),
    },
    {
      name: 'JSON',
      snippet: {
        tag: 'demo-card',
        attributes: [{ name: 'items', value: [{ label: 'A' }] }],
        cssProperties: [],
        slots: [],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(
          `"html\`<demo-card items="[{&quot;label&quot;:&quot;A&quot;}]"></demo-card>\`"`
        ),
    },
    {
      name: 'css properties',
      snippet: {
        tag: 'demo-card',
        attributes: [{ name: 'label', value: 'Save' }],
        cssProperties: [
          { name: '--accent', value: 'teal' },
          { name: '--empty', value: '' },
          { name: '--gap', value: 2 },
        ],
        slots: [],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(
          `"html\`<demo-card label="Save" style="--accent: teal; --gap: 2;"></demo-card>\`"`
        ),
    },
    {
      name: 'slots',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        slots: [
          { name: 'default', html: 'Body <b>text</b>' },
          { name: 'actions', html: '<button>Go</button>' },
          { name: 'footer', html: '<b>One</b><i>Two</i>' },
        ],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "html\`<demo-card>
            Body <b>text</b>
            <button slot="actions">Go</button>
            <b slot="footer">One</b>
            <i slot="footer">Two</i>
          </demo-card>\`"
        `),
    },
    {
      name: 'existing slot attribute',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        slots: [{ name: 'actions', html: '<button slot="menu">Go</button>' }],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "html\`<demo-card>
            <button slot="actions">Go</button>
          </demo-card>\`"
        `),
    },
    {
      name: 'empty slot',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        slots: [
          { name: 'default', html: '' },
          { name: 'actions', html: null },
          { name: 'footer', html: undefined },
        ],
        styleRules: [],
      },
      assert: (value) => expect(value).toMatchInlineSnapshot(`"html\`<demo-card></demo-card>\`"`),
    },
    {
      name: 'nested same tag slot',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        slots: [{ name: 'actions', html: '<button><button>Inner</button></button>' }],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "html\`<demo-card>
            <button slot="actions">
              <button>Inner</button>
            </button>
          </demo-card>\`"
        `),
    },
    {
      name: 'two sibling element slot',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        slots: [{ name: 'actions', html: '<b>a</b> and <b>c</b>' }],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "html\`<demo-card>
            <b slot="actions">a</b>
            <span slot="actions">and</span>
            <b slot="actions">c</b>
          </demo-card>\`"
        `),
    },
    {
      name: 'text then element slot',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        slots: [{ name: 'actions', html: 'before <button>Go</button>' }],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "html\`<demo-card>
            <span slot="actions">before</span>
            <button slot="actions">Go</button>
          </demo-card>\`"
        `),
    },
    {
      name: 'self-closing slot',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        slots: [{ name: 'actions', html: '<button />' }],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "html\`<demo-card>
            <button slot="actions"></button>
          </demo-card>\`"
        `),
    },
    {
      name: 'parts and states',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        slots: [],
        styleRules: [
          { selector: 'demo-card::part(panel)', declarations: 'color: red;' },
          { selector: 'demo-card:state(active)', declarations: 'outline: 1px solid;' },
        ],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "html\`<style>
            demo-card::part(panel) { color: red; }
            demo-card:state(active) { outline: 1px solid; }
          </style>
          <demo-card></demo-card>\`"
        `),
    },
    {
      name: 'root-only listeners',
      snippet: {
        tag: 'demo-card',
        attributes: [{ name: 'label', value: 'Save' }],
        cssProperties: [],
        listeners: [
          { event: 'my-change', handler: '(event) => {}' },
          { event: 'my-close', handler: '() => {}' },
        ],
        slots: [],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(
          `"html\`<demo-card label="Save" @my-change=\${(event) => {}} @my-close=\${() => {}}></demo-card>\`"`
        ),
    },
    {
      name: 'duplicate listener event',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        listeners: [
          { event: 'my-change', handler: '(event) => first(event)' },
          { event: 'my-change', handler: '(event) => second(event)' },
          { event: 'my-close', handler: '() => {}' },
        ],
        slots: [],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(
          `"html\`<demo-card @my-change=\${(event) => first(event)} @my-close=\${() => {}}></demo-card>\`"`
        ),
    },
    {
      name: 'nested-only listeners',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        listeners: [{ event: 'click', handler: '() => {}', tag: 'button' }],
        slots: [{ name: 'default', html: '<button>Go</button>' }],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "html\`<demo-card>
            <button>Go</button>
          </demo-card>\`"
        `),
    },
    {
      name: 'mixed listener targets',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        listeners: [
          { event: 'my-change', handler: '() => {}', tag: 'demo-card' },
          { event: 'click', handler: '() => {}', tag: 'button' },
          { event: 'click', handler: '() => second()', tag: 'button' },
        ],
        slots: [{ name: 'default', html: '<button>Go</button>' }],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "html\`<demo-card @my-change=\${() => {}}>
            <button>Go</button>
          </demo-card>\`"
        `),
    },
    {
      name: 'template literal syntax in text',
      snippet: {
        tag: 'demo-card',
        attributes: [{ name: 'label', value: 'a `b` ${c} \\d' }],
        cssProperties: [],
        slots: [{ name: 'default', html: 'Costs ${price} `now`' }],
        styleRules: [{ selector: 'demo-card::part(label)', declarations: "content: '\\201C';" }],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
        "html\`<style>
          demo-card::part(label) { content: '\\\\201C'; }
        </style>
        <demo-card label="a \\\`b\\\` \\\${c} \\\\d">Costs \\\${price} \\\`now\\\`</demo-card>\`"
      `),
    },
    {
      name: 'expressions, left as code',
      snippet: {
        tag: 'demo-card',
        attributes: [
          { name: 'items', value: undefined, expression: "['`a`']", expressionName: '.items' },
        ],
        cssProperties: [],
        properties: [{ name: 'config', expression: '{ size: `${x}` }' }],
        listeners: [{ event: 'select', handler: '() => log(`${id}`)' }],
        slots: [{ name: 'default', html: undefined, expression: '`<b>${x}</b>`' }],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
        "html\`<demo-card
          .items=\${['\`a\`']}
          .config=\${{ size: \`\${x}\` }}
          @select=\${() => log(\`\${id}\`)}
        >
          \${unsafeHTML(\`<b>\${x}</b>\`)}
        </demo-card>\`"
      `),
    },
    {
      name: 'everything together',
      snippet: {
        tag: 'demo-card',
        attributes: [{ name: 'label', value: 'Save' }],
        cssProperties: [{ name: '--accent', value: 'teal' }],
        slots: [{ name: 'default', html: 'Body' }],
        styleRules: [{ selector: 'demo-card::part(panel)', declarations: 'color: red;' }],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "html\`<style>
            demo-card::part(panel) { color: red; }
          </style>
          <demo-card label="Save" style="--accent: teal;">Body</demo-card>\`"
        `),
    },
  ];

  it.each(printCases)('$name', ({ snippet, assert }) => {
    assert(printSnippet(withDefaults(snippet), LIT));
  });
});

describe('printSnippet with HTML', () => {
  const printCases: PrintCase[] = [
    {
      name: 'attributes only',
      snippet: {
        tag: 'demo-card',
        attributes: [{ name: 'label', value: 'Save & <go>' }],
        cssProperties: [],
        slots: [],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`"<demo-card label="Save &amp; &lt;go>"></demo-card>"`),
    },
    {
      name: 'booleans',
      snippet: {
        tag: 'demo-card',
        attributes: [
          { name: 'disabled', value: true },
          { name: 'hidden', value: false },
          { name: 'empty', value: '' },
          { name: 'label', value: '', viaField: true },
        ],
        cssProperties: [],
        slots: [],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`"<demo-card disabled label=""></demo-card>"`),
    },
    {
      name: 'JSON',
      snippet: {
        tag: 'demo-card',
        attributes: [{ name: 'items', value: [{ label: 'A' }] }],
        cssProperties: [],
        slots: [],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(
          `"<demo-card items="[{&quot;label&quot;:&quot;A&quot;}]"></demo-card>"`
        ),
    },
    {
      name: 'css properties',
      snippet: {
        tag: 'demo-card',
        attributes: [{ name: 'label', value: 'Save' }],
        cssProperties: [
          { name: '--accent', value: 'teal' },
          { name: '--empty', value: '' },
          { name: '--gap', value: 2 },
        ],
        slots: [],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(
          `"<demo-card label="Save" style="--accent: teal; --gap: 2;"></demo-card>"`
        ),
    },
    {
      name: 'slots',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        slots: [
          { name: 'default', html: 'Body <b>text</b>' },
          { name: 'actions', html: '<button>Go</button>' },
          { name: 'footer', html: '<b>One</b><i>Two</i>' },
        ],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "<demo-card>
            Body <b>text</b>
            <button slot="actions">Go</button>
            <b slot="footer">One</b>
            <i slot="footer">Two</i>
          </demo-card>"
        `),
    },
    {
      name: 'existing slot attribute',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        slots: [{ name: 'actions', html: '<button slot="menu">Go</button>' }],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "<demo-card>
            <button slot="actions">Go</button>
          </demo-card>"
        `),
    },
    {
      name: 'empty slot',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        slots: [
          { name: 'default', html: '' },
          { name: 'actions', html: null },
          { name: 'footer', html: undefined },
        ],
        styleRules: [],
      },
      assert: (value) => expect(value).toMatchInlineSnapshot(`"<demo-card></demo-card>"`),
    },
    {
      name: 'nested same tag slot',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        slots: [{ name: 'actions', html: '<button><button>Inner</button></button>' }],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "<demo-card>
            <button slot="actions">
              <button>Inner</button>
            </button>
          </demo-card>"
        `),
    },
    {
      name: 'two sibling element slot',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        slots: [{ name: 'actions', html: '<b>a</b> and <b>c</b>' }],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "<demo-card>
            <b slot="actions">a</b>
            <span slot="actions">and</span>
            <b slot="actions">c</b>
          </demo-card>"
        `),
    },
    {
      name: 'text then element slot',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        slots: [{ name: 'actions', html: 'before <button>Go</button>' }],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "<demo-card>
            <span slot="actions">before</span>
            <button slot="actions">Go</button>
          </demo-card>"
        `),
    },
    {
      name: 'self-closing slot',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        slots: [{ name: 'actions', html: '<button />' }],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "<demo-card>
            <button slot="actions"></button>
          </demo-card>"
        `),
    },
    {
      name: 'parts and states',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        slots: [],
        styleRules: [
          { selector: 'demo-card::part(panel)', declarations: 'color: red;' },
          { selector: 'demo-card:state(active)', declarations: 'outline: 1px solid;' },
        ],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "<style>
            demo-card::part(panel) { color: red; }
            demo-card:state(active) { outline: 1px solid; }
          </style>
          <demo-card></demo-card>"
        `),
    },
    {
      name: 'root-only listeners',
      snippet: {
        tag: 'demo-card',
        attributes: [{ name: 'label', value: 'Save' }],
        cssProperties: [],
        listeners: [
          { event: 'my-change', handler: '(event) => {}' },
          { event: 'my-close', handler: '() => {}' },
        ],
        slots: [],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "<demo-card label="Save"></demo-card>
          <script>
            {
              const host = document.currentScript.previousElementSibling;
              host.addEventListener('my-change', (event) => {});
              host.addEventListener('my-close', () => {});
            }
          </script>"
        `),
    },
    {
      name: 'duplicate listener event',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        listeners: [
          { event: 'my-change', handler: '(event) => first(event)' },
          { event: 'my-change', handler: '(event) => second(event)' },
          { event: 'my-close', handler: '() => {}' },
        ],
        slots: [],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "<demo-card></demo-card>
          <script>
            {
              const host = document.currentScript.previousElementSibling;
              host.addEventListener('my-change', (event) => first(event));
              host.addEventListener('my-close', () => {});
            }
          </script>"
        `),
    },
    {
      name: 'nested-only listeners',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        listeners: [{ event: 'click', handler: '() => {}', tag: 'button' }],
        slots: [{ name: 'default', html: '<button>Go</button>' }],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "<demo-card>
            <button>Go</button>
          </demo-card>"
        `),
    },
    {
      name: 'mixed listener targets',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        listeners: [
          { event: 'my-change', handler: '() => {}', tag: 'demo-card' },
          { event: 'click', handler: '() => {}', tag: 'button' },
          { event: 'click', handler: '() => second()', tag: 'button' },
        ],
        slots: [{ name: 'default', html: '<button>Go</button>' }],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "<demo-card>
            <button>Go</button>
          </demo-card>
          <script>
            {
              const host = document.currentScript.previousElementSibling;
              host.addEventListener('my-change', () => {});
            }
          </script>"
        `),
    },
    {
      name: 'event name containing script close',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        listeners: [{ event: 'before</script>after', handler: '() => {}' }],
        slots: [],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "<demo-card></demo-card>
          <script>
            {
              const host = document.currentScript.previousElementSibling;
              host.addEventListener('before\\x3C/script>after', () => {});
            }
          </script>"
        `),
    },
    {
      name: 'handler containing script close',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        listeners: [{ event: 'click', handler: "() => '</script>'" }],
        slots: [],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "<demo-card></demo-card>
          <script>
            {
              const host = document.currentScript.previousElementSibling;
              host.addEventListener('click', () => '\\x3C/script>');
            }
          </script>"
        `),
    },
    {
      name: 'handler whose script close is already escaped, or follows an escaped backslash',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        listeners: [{ event: 'click', handler: String.raw`() => ['\</script>', '\\</script>']` }],
        slots: [],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "<demo-card></demo-card>
          <script>
            {
              const host = document.currentScript.previousElementSibling;
              host.addEventListener('click', () => ['\\x3C/script>', '\\\\\\x3C/script>']);
            }
          </script>"
        `),
    },
    {
      name: 'handler containing html comment open',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        listeners: [{ event: 'click', handler: "() => '<!--'" }],
        slots: [],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "<demo-card></demo-card>
          <script>
            {
              const host = document.currentScript.previousElementSibling;
              host.addEventListener('click', () => '\\x3C!--');
            }
          </script>"
        `),
    },
    {
      name: 'handler containing script open',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        listeners: [{ event: 'click', handler: "() => '<!--<script>'" }],
        slots: [],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "<demo-card></demo-card>
          <script>
            {
              const host = document.currentScript.previousElementSibling;
              host.addEventListener('click', () => '\\x3C!--<script>');
            }
          </script>"
        `),
    },
    {
      name: 'listener tag with quote',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        listeners: [{ event: 'click', handler: '() => {}', tag: "x-'button" }],
        slots: [{ name: 'default', html: "<x-'button>Go</x-'button>" }],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "<demo-card>
            <x-'button>Go</x-'button>
          </demo-card>"
        `),
    },
    {
      name: 'properties and listeners in one script',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        properties: [
          { name: 'items', expression: "[\n    'a',\n  ]", arg: 'items' },
          { name: 'data-x', expression: "'</script>'" },
          { name: 'text', expression: '`a\nb`' },
          { name: 'unset', expression: undefined, arg: 'unset' },
        ],
        listeners: [{ event: 'click', handler: '() => {\n    go();\n  }' }],
        slots: [],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "<demo-card></demo-card>
          <script>
            {
              const host = document.currentScript.previousElementSibling;
              host.items = [
                'a',
              ];
              host['data-x'] = '\\x3C/script>';
              host.text = \`a
          b\`;
              host.addEventListener('click', () => {
                go();
              });
            }
          </script>"
        `),
    },
    {
      name: 'property name and regex containing script close',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        properties: [{ name: 'x</script><img src=x>\ny', expression: '/<\\/script>/i' }],
        listeners: [{ event: 'click', handler: "() => /[</]script/.test('</Script>')" }],
        slots: [],
        styleRules: [],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
        "<demo-card></demo-card>
        <script>
          {
            const host = document.currentScript.previousElementSibling;
            host['x\\x3C/script>\\x3Cimg src=x>\\ny'] = /<\\/script>/i;
            host.addEventListener('click', () => /[</]script/.test('\\x3C/Script>'));
          }
        </script>"
      `),
    },
    {
      name: 'unset properties only',
      snippet: {
        tag: 'demo-card',
        attributes: [],
        cssProperties: [],
        properties: [{ name: 'items', expression: undefined, arg: 'items' }],
        slots: [],
        styleRules: [],
      },
      assert: (value) => expect(value).toMatchInlineSnapshot(`"<demo-card></demo-card>"`),
    },
    {
      name: 'everything together',
      snippet: {
        tag: 'demo-card',
        attributes: [{ name: 'label', value: 'Save' }],
        cssProperties: [{ name: '--accent', value: 'teal' }],
        slots: [{ name: 'default', html: 'Body' }],
        styleRules: [{ selector: 'demo-card::part(panel)', declarations: 'color: red;' }],
      },
      assert: (value) =>
        expect(value).toMatchInlineSnapshot(`
          "<style>
            demo-card::part(panel) { color: red; }
          </style>
          <demo-card label="Save" style="--accent: teal;">Body</demo-card>"
        `),
    },
  ];

  it.each(printCases)('$name', ({ snippet, assert }) => {
    assert(printSnippet(withDefaults(snippet), HTML));
  });
});

describe('printSnippet with HTML, template', () => {
  it.each([
    {
      name: 'one hole for the script',
      properties: [
        { name: 'items', expression: '[1]', arg: 'items' },
        { name: 'config', expression: undefined, arg: 'v' },
      ],
      expected: [
        '<demo-card></demo-card>',
        '⟦script items,v properties=[{"name":"items","arg":"items","code":"[1]"},{"name":"config","arg":"v"}] listeners=[] language="html"⟫<script>',
        '  {',
        '    const host = document.currentScript.previousElementSibling;',
        '    host.items = [1];',
        '  }',
        '</script>⟧',
      ].join('\n'),
    },
    {
      name: 'one hole that prints nothing while no property is set',
      properties: [
        { name: 'items', expression: undefined, arg: 'items' },
        { name: 'config', expression: undefined, arg: 'v' },
      ],
      expected:
        '<demo-card></demo-card>⟦script items,v properties=[{"name":"items","arg":"items"},{"name":"config","arg":"v"}] listeners=[] language="html" ~"\\n"⟫⟧',
    },
  ] satisfies {
    name: string;
    properties: ElementSnippet['properties'];
    expected: string;
  }[])('$name', ({ properties, expected }) => {
    const snippet = withDefaults({
      tag: 'demo-card',
      attributes: [],
      cssProperties: [],
      properties,
      slots: [],
      styleRules: [],
    });
    const marks = createHoleMarks<HtmlHolePlace>([printSnippet(snippet, HTML)]);
    const template = marks.toTemplate(printSnippet(snippet, HTML, marks));
    expect(formatTemplate(template ?? [])).toBe(expected);
  });
});

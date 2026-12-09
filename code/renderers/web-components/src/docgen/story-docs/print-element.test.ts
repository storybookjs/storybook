import { describe, expect, it } from 'vitest';

import type { ElementSnippet } from './print-element.ts';
import { printLitSnippet } from './print-element.ts';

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

describe('printLitSnippet', () => {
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
            <span slot="footer">
              <b>One</b>
              <i>Two</i>
            </span>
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
            <span slot="actions">
              <button slot="menu">Go</button>
            </span>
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
            <span slot="actions"><b>a</b> and <b>c</b></span>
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
            <span slot="actions">before <button>Go</button></span>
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
            <span slot="actions">
              <button></button>
            </span>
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
    assert(printLitSnippet(withDefaults(snippet)));
  });
});

import { describe, expect, test } from 'vitest';
import {
  formatPropDocLines,
  formatPropJsDocTags,
  parseReactComponentMeta as parseComponentMeta,
  parseReactDocgen as parseDocgen,
  parseReactDocgenTypescript as parseDocgenTypescript,
} from './parse-react-docgen.ts';

/**
 * The fixtures below are real `react-docgen` / `react-docgen-typescript` payloads, while the
 * parsers are typed against the structural subset they actually read — so the literals carry
 * fields (`computed`, `name`, nullable defaults) the parameter types don't declare. Widening here
 * keeps the fixtures faithful to what the parsers receive in production.
 */
const parseReactDocgen = (input: unknown) =>
  parseDocgen(input as Parameters<typeof parseDocgen>[0]);
const parseReactDocgenTypescript = (input: unknown) =>
  parseDocgenTypescript(input as Parameters<typeof parseDocgenTypescript>[0]);
const parseReactComponentMeta = (input: unknown) =>
  parseComponentMeta(input as Parameters<typeof parseComponentMeta>[0]);

describe('parseReactDocgen', () => {
  test('prefers raw over computed for unions (and copies default/required)', () => {
    const result = parseReactDocgen({
      props: {
        size: {
          description: 'Visual size',
          required: false,
          defaultValue: { value: '"md"', computed: false },
          tsType: {
            name: 'union',
            raw: '"sm" | "md" | "lg"',
            elements: [
              { name: 'literal', value: '"sm"' },
              { name: 'literal', value: '"md"' },
              { name: 'literal', value: '"lg"' },
            ],
          },
        },
      },
    });
    expect(result).toMatchInlineSnapshot(`
      {
        "props": {
          "size": {
            "defaultValue": ""md"",
            "description": "Visual size",
            "required": false,
            "type": ""sm" | "md" | "lg"",
          },
        },
      }
    `);
  });

  test('serializes union when raw is missing', () => {
    const result = parseReactDocgen({
      props: {
        tone: {
          description: 'Semantic tone',
          required: false,
          tsType: {
            name: 'union',
            elements: [
              { name: 'literal', value: '"primary"' },
              { name: 'literal', value: '"secondary"' },
            ],
          },
        },
      },
    });
    expect(result).toMatchInlineSnapshot(`
      {
        "props": {
          "tone": {
            "defaultValue": undefined,
            "description": "Semantic tone",
            "required": false,
            "type": ""primary" | "secondary"",
          },
        },
      }
    `);
  });

  test('serializes intersection', () => {
    const result = parseReactDocgen({
      props: {
        options: {
          tsType: {
            name: 'intersection',
            elements: [
              {
                name: 'Record',
                elements: [{ name: 'string' }, { name: 'number' }],
              },
              {
                name: 'signature',
                type: 'object',
                signature: {
                  properties: [{ key: 'a', value: { name: 'string', required: true } }],
                },
              },
            ],
          },
        },
      },
    });
    expect(result).toMatchInlineSnapshot(`
      {
        "props": {
          "options": {
            "defaultValue": undefined,
            "description": undefined,
            "required": undefined,
            "type": "Record<string, number> & { a: string }",
          },
        },
      }
    `);
  });

  test('serializes Array fallback as T[]', () => {
    const result = parseReactDocgen({
      props: {
        tags: {
          tsType: { name: 'Array', elements: [{ name: 'string' }] },
          defaultValue: { value: '[]', computed: false },
        },
      },
    });
    expect(result).toMatchInlineSnapshot(`
      {
        "props": {
          "tags": {
            "defaultValue": "[]",
            "description": undefined,
            "required": undefined,
            "type": "string[]",
          },
        },
      }
    `);
  });

  test('serializes tuple', () => {
    const result = parseReactDocgen({
      props: {
        anchor: {
          tsType: {
            name: 'tuple',
            elements: [{ name: 'literal', value: '"x"' }, { name: 'number' }],
          },
        },
      },
    });
    expect(result).toMatchInlineSnapshot(`
      {
        "props": {
          "anchor": {
            "defaultValue": undefined,
            "description": undefined,
            "required": undefined,
            "type": "["x", number]",
          },
        },
      }
    `);
  });

  test('serializes literal', () => {
    const result = parseReactDocgen({
      props: {
        variant: {
          tsType: { name: 'literal', value: '"solid"' },
        },
      },
    });
    expect(result).toMatchInlineSnapshot(`
      {
        "props": {
          "variant": {
            "defaultValue": undefined,
            "description": undefined,
            "required": undefined,
            "type": ""solid"",
          },
        },
      }
    `);
  });

  test('serializes function signature', () => {
    const result = parseReactDocgen({
      props: {
        onClick: {
          description: 'Click handler',
          tsType: {
            name: 'signature',
            type: 'function',
            signature: {
              arguments: [{ name: 'ev', type: { name: 'MouseEvent' } }],
              return: { name: 'void' },
            },
          },
        },
      },
    });
    expect(result).toMatchInlineSnapshot(`
      {
        "props": {
          "onClick": {
            "defaultValue": undefined,
            "description": "Click handler",
            "required": undefined,
            "type": "(ev: MouseEvent) => void",
          },
        },
      }
    `);
  });

  test('serializes object signature with required and optional properties', () => {
    const result = parseReactDocgen({
      props: {
        asKind: {
          tsType: {
            name: 'signature',
            type: 'object',
            signature: {
              properties: [
                {
                  key: 'kind',
                  value: { name: 'literal', value: '"button"', required: true },
                },
                {
                  key: 'type',
                  value: {
                    name: 'union',
                    raw: '"button" | "submit" | "reset"',
                    required: false,
                  },
                },
              ],
            },
          },
          defaultValue: {
            value: '{ kind: "button", type: "button" }',
            computed: false,
          },
        },
      },
    });
    expect(result).toMatchInlineSnapshot(`
      {
        "props": {
          "asKind": {
            "defaultValue": "{ kind: "button", type: "button" }",
            "description": undefined,
            "required": undefined,
            "type": "{ kind: "button"; type?: "button" | "submit" | "reset" }",
          },
        },
      }
    `);
  });

  test('generic type serialization and bare names', () => {
    const result = parseReactDocgen({
      props: {
        items: {
          tsType: {
            name: 'Array',
            elements: [{ name: 'Item', elements: [{ name: 'TMeta' }] }],
          },
        },
        children: { tsType: { name: 'ReactNode' } },
      },
    });
    expect(result).toMatchInlineSnapshot(`
      {
        "props": {
          "children": {
            "defaultValue": undefined,
            "description": undefined,
            "required": undefined,
            "type": "ReactNode",
          },
          "items": {
            "defaultValue": undefined,
            "description": undefined,
            "required": undefined,
            "type": "Item<TMeta>[]",
          },
        },
      }
    `);
  });

  test('handles undefined tsType and defaultValue null', () => {
    const result = parseReactDocgen({
      props: {
        icon: {
          tsType: undefined,
          defaultValue: { value: null, computed: false },
          required: true,
        },
      },
    });
    expect(result).toMatchInlineSnapshot(`
      {
        "props": {
          "icon": {
            "defaultValue": null,
            "description": undefined,
            "required": true,
            "type": undefined,
          },
        },
      }
    `);
  });
});

describe('parseReactDocgenTypescript', () => {
  test('parses basic props with type.name', () => {
    const result = parseReactDocgenTypescript({
      displayName: 'Button',
      filePath: 'src/Button.tsx',
      description: 'A button component',
      methods: [],
      props: {
        label: {
          name: 'label',
          description: 'The button label',
          type: { name: 'string' },
          defaultValue: null,
          required: true,
        },
        disabled: {
          name: 'disabled',
          description: 'Whether the button is disabled',
          type: { name: 'boolean' },
          defaultValue: { value: 'false' },
          required: false,
        },
      },
    });
    expect(result).toMatchInlineSnapshot(`
			{
			  "props": {
			    "disabled": {
			      "defaultValue": "false",
			      "description": "Whether the button is disabled",
			      "required": false,
			      "type": "boolean",
			    },
			    "label": {
			      "defaultValue": undefined,
			      "description": "The button label",
			      "required": true,
			      "type": "string",
			    },
			  },
			}
		`);
  });

  test('prefers type.raw over type.name for enums', () => {
    const result = parseReactDocgenTypescript({
      displayName: 'Button',
      filePath: 'src/Button.tsx',
      description: '',
      methods: [],
      props: {
        variant: {
          name: 'variant',
          description: 'The variant',
          type: {
            name: 'enum',
            raw: '"primary" | "secondary" | "danger"',
            value: [{ value: '"primary"' }, { value: '"secondary"' }, { value: '"danger"' }],
          },
          defaultValue: { value: 'primary' },
          required: false,
        },
      },
    });
    expect(result).toMatchInlineSnapshot(`
			{
			  "props": {
			    "variant": {
			      "defaultValue": "primary",
			      "description": "The variant",
			      "required": false,
			      "type": ""primary" | "secondary" | "danger"",
			    },
			  },
			}
		`);
  });

  test('falls back to type.name when type.raw is not present', () => {
    const result = parseReactDocgenTypescript({
      displayName: 'Callback',
      filePath: 'src/Callback.tsx',
      description: '',
      methods: [],
      props: {
        onClick: {
          name: 'onClick',
          description: 'Click handler',
          type: { name: '(event: MouseEvent) => void' },
          defaultValue: null,
          required: true,
        },
      },
    });
    expect(result).toMatchInlineSnapshot(`
			{
			  "props": {
			    "onClick": {
			      "defaultValue": undefined,
			      "description": "Click handler",
			      "required": true,
			      "type": "(event: MouseEvent) => void",
			    },
			  },
			}
		`);
  });

  test('handles empty description as undefined', () => {
    const result = parseReactDocgenTypescript({
      displayName: 'Box',
      filePath: 'src/Box.tsx',
      description: '',
      methods: [],
      props: {
        children: {
          name: 'children',
          description: '',
          type: { name: 'ReactNode' },
          defaultValue: null,
          required: false,
        },
      },
    });
    expect(result.props.children!.description).toBeUndefined();
  });

  test('handles empty props object', () => {
    const result = parseReactDocgenTypescript({
      displayName: 'Empty',
      filePath: 'src/Empty.tsx',
      description: '',
      methods: [],
      props: {},
    });
    expect(result).toMatchInlineSnapshot(`
      {
        "props": {},
      }
    `);
  });
});

describe.each([
  ['parseReactDocgenTypescript', parseReactDocgenTypescript],
  ['parseReactComponentMeta', parseReactComponentMeta],
])('%s named-alias enums (#35778)', (_parserName, parseComponentDocLike) => {
  test('renders the full union for a named-alias enum whose raw is only the alias name', () => {
    const result = parseComponentDocLike({
      displayName: 'Button',
      filePath: 'src/Button.tsx',
      description: '',
      methods: [],
      props: {
        size: {
          name: 'size',
          description: 'Visual size',
          type: {
            name: 'enum',
            raw: 'Size',
            value: [{ value: '"small"' }, { value: '"medium"' }, { value: '"large"' }],
          },
          defaultValue: null,
          required: false,
        },
      },
    });
    expect(result.props.size!.type).toBe('"small" | "medium" | "large"');
  });

  test('joins inline union members back to the exact string raw already holds', () => {
    const raw = '"primary" | "secondary" | "danger"';
    const result = parseComponentDocLike({
      displayName: 'Button',
      filePath: 'src/Button.tsx',
      description: '',
      methods: [],
      props: {
        variant: {
          name: 'variant',
          description: 'The variant',
          type: {
            name: 'enum',
            raw,
            value: [{ value: '"primary"' }, { value: '"secondary"' }, { value: '"danger"' }],
          },
          defaultValue: null,
          required: false,
        },
      },
    });
    // Byte-identical to the previous `raw` output for inline unions.
    expect(result.props.variant!.type).toBe(raw);
  });

  test.each([
    { name: 'an inline union', raw: 'boolean | null', members: ['true', 'false', 'null'] },
    { name: 'a named alias', raw: 'Enabled', members: ['null', 'false', 'true'] },
  ])('spells a nullable boolean from $name as boolean | null', ({ raw, members }) => {
    const result = parseComponentDocLike({
      displayName: 'Button',
      filePath: 'src/Button.tsx',
      description: '',
      methods: [],
      props: {
        active: {
          name: 'active',
          description: '',
          type: { name: 'enum', raw, value: members.map((value) => ({ value })) },
          defaultValue: null,
          required: false,
        },
      },
    });
    expect(result.props.active!.type).toBe('boolean | null');
  });

  test('keeps flat type.name for non-enum props', () => {
    const result = parseComponentDocLike({
      displayName: 'Button',
      filePath: 'src/Button.tsx',
      description: '',
      methods: [],
      props: {
        label: {
          name: 'label',
          description: 'The label',
          type: { name: 'string' },
          defaultValue: null,
          required: true,
        },
        onClick: {
          name: 'onClick',
          description: 'Click handler',
          type: { name: '(event: MouseEvent) => void' },
          defaultValue: null,
          required: true,
        },
      },
    });
    expect(result.props.label!.type).toBe('string');
    expect(result.props.onClick!.type).toBe('(event: MouseEvent) => void');
  });
});

describe.each([
  ['parseReactDocgenTypescript', parseReactDocgenTypescript],
  ['parseReactComponentMeta', parseReactComponentMeta],
])('%s component tags', (_parserName, parseComponentDocLike) => {
  test('normalizes flat tag values into arrays', () => {
    const result = parseComponentDocLike({
      displayName: 'Button',
      filePath: 'src/Button.tsx',
      description: '',
      methods: [],
      tags: {
        deprecated: 'Use NewButton instead.',
        since: '1.2.3',
      },
      props: {},
    });

    expect(result).toMatchInlineSnapshot(`
      {
        "props": {},
        "tags": {
          "deprecated": [
            "Use NewButton instead.",
          ],
          "since": [
            "1.2.3",
          ],
        },
      }
    `);
  });

  test('omits tags when the component has no tags', () => {
    const result = parseComponentDocLike({
      displayName: 'Button',
      filePath: 'src/Button.tsx',
      description: '',
      methods: [],
      props: {},
    });

    expect(result).toMatchInlineSnapshot(`
      {
        "props": {},
      }
    `);
  });

  test('renders non-string tag values instead of dropping them', () => {
    const result = parseComponentDocLike({
      displayName: 'Button',
      filePath: 'src/Button.tsx',
      description: '',
      methods: [],
      tags: {
        deprecated: 'Use NewButton instead.',
        since: 123,
        see: null,
        author: ['Ada', 'Grace'],
        meta: { owner: 'design-system' },
        experimental: true,
      },
      props: {},
    });

    expect(result).toMatchInlineSnapshot(`
      {
        "props": {},
        "tags": {
          "author": [
            "Ada",
            "Grace",
          ],
          "deprecated": [
            "Use NewButton instead.",
          ],
          "experimental": [
            "true",
          ],
          "meta": [
            "{"owner":"design-system"}",
          ],
          "see": [
            "",
          ],
          "since": [
            "123",
          ],
        },
      }
    `);
  });
});

describe('parseReactComponentMeta', () => {
  test('preserves per-prop jsDocTags when present and omits when absent', () => {
    const result = parseReactComponentMeta({
      displayName: 'Stack',
      filePath: 'src/Stack.tsx',
      description: '',
      methods: [],
      props: {
        gap: {
          name: 'gap',
          description: 'Space between children.',
          jsDocTags: {
            example: ['"4"', '{ initial: "2", md: "4" }'],
            default: ['"0"'],
          },
          type: { name: 'string' },
          defaultValue: { value: '"0"' },
          required: false,
        },
        plain: {
          name: 'plain',
          description: 'Plain prop',
          type: { name: 'boolean' },
          defaultValue: null,
          required: false,
        },
      },
    });

    expect(result).toMatchInlineSnapshot(`
      {
        "props": {
          "gap": {
            "defaultValue": ""0"",
            "description": "Space between children.",
            "jsDocTags": {
              "default": [
                ""0"",
              ],
              "example": [
                ""4"",
                "{ initial: "2", md: "4" }",
              ],
            },
            "required": false,
            "type": "string",
          },
          "plain": {
            "defaultValue": undefined,
            "description": "Plain prop",
            "required": false,
            "type": "boolean",
          },
        },
      }
    `);
  });
});

describe('formatPropJsDocTags', () => {
  test('formats @example and non-default tags while skipping default, type, and ignore', () => {
    expect(
      formatPropJsDocTags({
        example: ['"4"', '```tsx\n<Stack gap="4" />\n```'],
        deprecated: ['Use spacing'],
        readonly: [''],
        default: ['"0"'],
        defaultValue: ['"0"'],
        type: ['string'],
        ignore: [''],
      })
    ).toEqual([
      '@example "4"',
      '@example',
      '```tsx',
      '<Stack gap="4" />',
      '```',
      '@deprecated Use spacing',
      '@readonly',
    ]);
  });
});

describe('formatPropDocLines', () => {
  test('combines trimmed multiline descriptions and formatted JSDoc tags', () => {
    expect(
      formatPropDocLines({
        description: '  First line.\n\nSecond line.  ',
        jsDocTags: {
          example: ['"4"'],
          default: ['"0"'],
        },
      })
    ).toEqual(['First line.', '', 'Second line.', '@example "4"']);
  });

  test('omits empty descriptions while keeping associated JSDoc tags', () => {
    expect(formatPropDocLines({ description: '   ' })).toEqual([]);
    expect(
      formatPropDocLines({
        description: '',
        jsDocTags: { example: ['"column"'] },
      })
    ).toEqual(['@example "column"']);
  });
});

import { describe, expect, it } from 'vitest';

import { parseTypeText, type ParsedTypeText } from './parse-type-text.ts';

describe('parseTypeText', () => {
  it.each([
    {
      input: "'a'",
      output: { type: { name: 'enum', value: ['a'] } },
    },
    {
      input: "'a' | 'b' | undefined",
      output: { type: { name: 'enum', value: ['a', 'b'] } },
    },
    {
      input: '"a" | "b"',
      output: { type: { name: 'enum', value: ['a', 'b'] } },
    },
    {
      input: "'a' | 'b' | string",
      output: { type: { name: 'string' } },
    },
    {
      input: "'a' | (string & {})",
      output: { type: { name: 'enum', value: ['a'] } },
    },
    {
      input: "'a' | ('b' | 'c')",
      output: { type: { name: 'enum', value: ['a', 'b', 'c'] } },
    },
    {
      input: "('a' | 'b') | undefined",
      output: { type: { name: 'enum', value: ['a', 'b'] } },
    },
    {
      input: "'a' | 'b' | null",
      output: { type: { name: 'enum', value: ['a', 'b', null] } },
    },
    {
      input: "null | 'a' | 'b' | undefined",
      output: { type: { name: 'enum', value: ['a', 'b', null] } },
    },
    {
      input: 'boolean | null',
      output: { type: { name: 'enum', value: [true, false, null] } },
    },
    {
      input: 'true | false | null',
      output: { type: { name: 'enum', value: [true, false, null] } },
    },
    {
      input: 'true | null',
      output: { type: { name: 'boolean' } },
    },
    {
      input: "('a' | null)[]",
      output: {
        type: { name: 'array', value: { name: 'enum', value: ['a'] } },
        control: { type: 'multi-select' },
        options: ['a'],
      },
    },
    {
      input: '1 | 2 | 3',
      output: { type: { name: 'enum', value: [1, 2, 3] } },
    },
    {
      input: 'true | false',
      output: { type: { name: 'boolean' } },
    },
    {
      input: 'string | number',
      output: { type: { name: 'string' } },
    },
    {
      input: 'boolean | number',
      output: { type: { name: 'other', value: 'boolean | number' } },
    },
    {
      input: 'number | boolean',
      output: { type: { name: 'other', value: 'number | boolean' } },
    },
    {
      input: 'number | SomeType',
      output: { type: { name: 'number' } },
    },
    {
      input: "'self' | { id: string }",
      output: {
        type: { name: 'other', value: "'self' | { id: string }" },
      },
    },
    {
      input: "'a' | Foo",
      output: { type: { name: 'other', value: "'a' | Foo" } },
    },
    {
      input: "'a' | SomeAlias",
      output: { type: { name: 'other', value: "'a' | SomeAlias" } },
    },
    {
      input: "'auto' | true",
      output: { type: { name: 'other', value: "'auto' | true" } },
    },
    {
      input: "boolean | 'auto'",
      output: { type: { name: 'other', value: "boolean | 'auto'" } },
    },
    {
      input: "'auto' | boolean",
      output: { type: { name: 'other', value: "'auto' | boolean" } },
    },
    {
      input: "number | 'auto'",
      output: { type: { name: 'other', value: "number | 'auto'" } },
    },
    {
      input: "object | 'a'",
      output: { type: { name: 'other', value: "object | 'a'" } },
    },
    {
      input: "'auto' | Date",
      output: { type: { name: 'other', value: "'auto' | Date" } },
    },
    {
      input: "'a' | () => void",
      output: { type: { name: 'other', value: "'a' | () => void" }, control: false },
    },
    {
      input: "'a' | Function",
      output: { type: { name: 'other', value: "'a' | Function" }, control: false },
    },
    {
      input: 'boolean | undefined',
      output: { type: { name: 'boolean' } },
    },
    {
      input: "Array<'a' | 'b'>",
      output: {
        type: { name: 'array', value: { name: 'enum', value: ['a', 'b'] } },
        control: { type: 'multi-select' },
        options: ['a', 'b'],
      },
    },
    {
      input: "('a' | 'b')[]",
      output: {
        type: { name: 'array', value: { name: 'enum', value: ['a', 'b'] } },
        control: { type: 'multi-select' },
        options: ['a', 'b'],
      },
    },
    {
      input: "Array<'a' | Foo>",
      output: {
        type: { name: 'array', value: { name: 'other', value: "'a' | Foo" } },
      },
    },
    {
      input: "('a' | Foo)[]",
      output: {
        type: { name: 'array', value: { name: 'other', value: "'a' | Foo" } },
      },
    },
    {
      input: 'Array<() => void>',
      output: { type: { name: 'array', value: { name: 'function' } } },
    },
    {
      input: '(() => void)[]',
      output: { type: { name: 'array', value: { name: 'function' } } },
    },
    {
      input: 'Date[]',
      output: { type: { name: 'array', value: { name: 'date' } } },
    },
    {
      input: 'Array<object>',
      output: { type: { name: 'array', value: { name: 'object', value: {} } } },
    },
    {
      input: 'number[][]',
      output: { type: { name: 'array', value: { name: 'array', value: { name: 'number' } } } },
    },
    {
      input: 'Array<(A) | (B)>',
      output: { type: { name: 'array', value: { name: 'other', value: 'A | B' } } },
    },
    {
      input: "Array<(x: number) => 'a' | 'b'>",
      output: { type: { name: 'array', value: { name: 'function' } } },
    },
    {
      input: 'string',
      output: { type: { name: 'string' } },
    },
    {
      input: 'number',
      output: { type: { name: 'number' } },
    },
    {
      input: 'bigint',
      output: { type: { name: 'number' } },
    },
    {
      input: 'boolean',
      output: { type: { name: 'boolean' } },
    },
    {
      input: 'Date | null',
      output: { type: { name: 'date' }, control: { type: 'date' } },
    },
    {
      input: '(size: Size) => void',
      output: { type: { name: 'function' } },
    },
    {
      input: '(a: string) => number',
      output: { type: { name: 'function' } },
    },
    {
      input: '((size: Size) => void) | undefined',
      output: { type: { name: 'function' } },
    },
    {
      input: 'Function',
      output: { type: { name: 'function' } },
    },
    {
      input: 'string[]',
      output: { type: { name: 'array', value: { name: 'string' } } },
    },
    {
      input: 'Array<number>',
      output: { type: { name: 'array', value: { name: 'number' } } },
    },
    {
      input: 'array',
      output: { type: { name: 'array', value: { name: 'other', value: '' } } },
    },
    {
      input: 'Array',
      output: { type: { name: 'array', value: { name: 'other', value: '' } } },
    },
    {
      input: 'object',
      output: { type: { name: 'object', value: {} } },
    },
    {
      input: 'Object',
      output: { type: { name: 'object', value: {} } },
    },
    {
      input: '{ id: string }',
      output: { type: { name: 'object', value: {} } },
    },
    {
      input: 'Record<string, number>',
      output: { type: { name: 'object', value: {} } },
    },
    {
      input: '{ onClick: () => void }',
      output: { type: { name: 'object', value: {} } },
    },
    {
      input: 'Record<string, () => void>',
      output: { type: { name: 'object', value: {} } },
    },
    {
      input: 'Promise<() => void>',
      output: { type: { name: 'object', value: {} } },
    },
    {
      input: 'MyType[]',
      output: { type: { name: 'array', value: { name: 'other', value: 'MyType' } } },
    },
    {
      input: 'Size',
      output: { type: { name: 'other', value: 'Size' }, control: false },
    },
    {
      input: 'HTMLElement | null',
      output: { type: { name: 'other', value: 'HTMLElement' }, control: false },
    },
    {
      input: 'string | undefined',
      output: { type: { name: 'string' } },
    },
    {
      input: 'number | null',
      output: { type: { name: 'number' } },
    },
    {
      input: '(() => Promise<void>) | undefined',
      output: { type: { name: 'function' } },
    },
    {
      input: '(\n    delegate: HTMLElement\n  ) => Promise<void> | void',
      output: { type: { name: 'function' } },
    },
    {
      input: '{\n    mainAxis?: number;\n    crossAxis?: number;\n    alignmentAxis?: number;\n  }',
      output: { type: { name: 'object', value: {} } },
    },
    {
      input: "\n  | 'small'\n  | 'medium'\n  | undefined",
      output: { type: { name: 'enum', value: ['small', 'medium'] } },
    },
    {
      input: "'a  b' | 'c'",
      output: { type: { name: 'enum', value: ['a  b', 'c'] } },
    },
    {
      input: '',
      output: undefined,
    },
    {
      input: undefined,
      output: undefined,
    },
  ] satisfies {
    input: string | undefined;
    output: ParsedTypeText | undefined;
  }[])('$input => $output', ({ input, output }) => {
    expect(parseTypeText(input)).toEqual(output);
  });

  it('caps deeply nested array parsing', () => {
    const deep = 'string' + '[]'.repeat(10_000);

    expect(() => parseTypeText(deep)).not.toThrow();
    expect(parseTypeText(deep)?.type.name).toBe('array');
  });
});

/**
 * How a declared input type reaches the props table, as both a summary and a control.
 *
 * The sources go through the real analyzer rather than hand-written type strings, because the two
 * halves drifting apart is the defect this guards: `TypeIndex.render` learned to emit `new ` and
 * `<T>` prefixes while the sbType predicate still only accepted a leading `(`, so a correct summary
 * came at the cost of the control. Feeding the predicate strings a test author picked would not
 * have caught that.
 */
import { describe, expect, it, vi } from 'vitest';

import { analyzeForExtraction, componentIn } from './analyzer/__testutils__/inline-source.ts';
import { extractArgTypesFromData } from './extract-arg-types.ts';

const inputTyped = (type: string) => {
  const component = componentIn(`
    import { Component, Input } from '@angular/core';

    export class Thing {}

    @Component({ selector: 'sb-probe', template: '' })
    export class ProbeComponent {
      @Input() value!: ${type};
    }
  `);
  return extractArgTypesFromData(component, { metadataJson: undefined, propsTable: 'all' }).value;
};

// `inputTyped` declares an input with no default, so every control it produces is also a required
// one.
const FUNCTION_CONTROL = { name: 'function', required: true };

describe('function-typed inputs', () => {
  it('keeps the signature and the function control for a plain arrow type', () => {
    const arg = inputTyped('(value: number) => string');
    expect(arg.table?.type?.summary).toBe('(value: number) => string');
    expect(arg.type).toEqual(FUNCTION_CONTROL);
  });

  it('keeps both for optional and rest parameters', () => {
    const arg = inputTyped('(a?: string, ...rest: number[]) => void');
    expect(arg.table?.type?.summary).toBe('(a?: string, ...rest: number[]) => void');
    expect(arg.type).toEqual(FUNCTION_CONTROL);
  });

  it('keeps both for a generic signature, whose rendered type leads with its type parameters', () => {
    const arg = inputTyped('<T>(value: T) => T');
    expect(arg.table?.type?.summary).toBe('<T>(value: T) => T');
    expect(arg.type).toEqual(FUNCTION_CONTROL);
  });

  it('keeps both for a constructor type, whose rendered type leads with `new`', () => {
    const arg = inputTyped('new (value: number) => Thing');
    expect(arg.table?.type?.summary).toBe('new (value: number) => Thing');
    expect(arg.type).toEqual(FUNCTION_CONTROL);
  });

  it('keeps both for a generic constructor type, which leads with both', () => {
    const arg = inputTyped('new <T>(value: T) => Thing');
    expect(arg.table?.type?.summary).toBe('new <T>(value: T) => Thing');
    expect(arg.type).toEqual(FUNCTION_CONTROL);
  });

  it('does not read a type that merely mentions a signature as a function', () => {
    const arg = inputTyped('Array<(value: number) => string>');
    expect(arg.table?.type?.summary).toBe('Array<(value: number) => string>');
    expect(arg.type).not.toEqual(FUNCTION_CONTROL);
  });
});

describe('primitive-union inputs', () => {
  it('keeps the boolean control and the write-union summary for the canonical booleanAttribute input', () => {
    const component = componentIn(`
      import { Component, booleanAttribute, input } from '@angular/core';

      @Component({ selector: 'sb-probe', template: '' })
      export class ProbeComponent {
        value = input<boolean, boolean | string>(false, { transform: booleanAttribute });
      }
    `);
    const arg = extractArgTypesFromData(component, {
      metadataJson: undefined,
      propsTable: 'all',
    }).value;

    expect(arg.type).toEqual({ name: 'boolean' });
    expect(arg.table?.type?.summary).toBe('boolean | string');
  });

  it('keeps the number control and the write-union summary for the canonical numberAttribute input', () => {
    const component = componentIn(`
      import { Component, input, numberAttribute } from '@angular/core';

      @Component({ selector: 'sb-probe', template: '' })
      export class ProbeComponent {
        value = input<number, number | string>(0, { transform: numberAttribute });
      }
    `);
    const arg = extractArgTypesFromData(component, {
      metadataJson: undefined,
      propsTable: 'all',
    }).value;

    expect(arg.type).toEqual({ name: 'number' });
    expect(arg.table?.type?.summary).toBe('number | string');
  });

  it('keeps the boolean control for a hand-written coercion transform on an @Input', () => {
    const component = componentIn(`
      import { Component, Input } from '@angular/core';

      @Component({ selector: 'sb-probe', template: '' })
      export class ProbeComponent {
        @Input({ transform: (value: string | boolean) => value === '' || !!value }) value = false;
      }
    `);
    const arg = extractArgTypesFromData(component, {
      metadataJson: undefined,
      propsTable: 'all',
    }).value;

    expect(arg.type).toEqual({ name: 'boolean' });
  });

  it('prefers number over string for a declared primitive union', () => {
    const arg = inputTyped('string | number');
    expect(arg.type).toEqual({ name: 'number', required: true });
    expect(arg.table?.type?.summary).toBe('string | number');
  });

  it('leaves a union that mixes a primitive with a named type on the catch-all', () => {
    const arg = inputTyped('string | Thing');
    expect(arg.type).toEqual({ name: 'other', value: 'empty-enum', required: true });
  });
});

describe('nullable literal-union inputs', () => {
  it.each([
    { input: "'sm' | 'md'", expected: { name: 'enum', value: ['sm', 'md'], required: true } },
    {
      input: "'sm' | 'md' | null",
      expected: { name: 'enum', value: ['sm', 'md', null], required: true },
    },
    { input: '1 | 2 | null', expected: { name: 'enum', value: [1, 2, null], required: true } },
    {
      input: 'boolean | null',
      expected: { name: 'enum', value: [true, false, null], required: true },
    },
    { input: 'boolean', expected: { name: 'boolean', required: true } },
    { input: 'string | null', expected: { name: 'string', required: true } },
  ])('gives $input its sbType', ({ input, expected }) => {
    expect(inputTyped(input).type).toEqual(expected);
  });
});

describe('class inputs', () => {
  // As spartan declares one, to merge it with the classes of its variants.
  const classInput = (type: string) => {
    const component = componentIn(`
      import { Component, input } from '@angular/core';

      type ClassValue = ClassValue[] | Record<string, unknown> | string | number | null | boolean | undefined;

      @Component({ selector: 'sb-probe', template: '' })
      export class ProbeComponent {
        readonly userClass = input<${type}>(undefined, { alias: 'class' });
      }
    `);
    return extractArgTypesFromData(component, { metadataJson: undefined, propsTable: 'all' }).class;
  };

  it('offers a class the component declares as text, and keeps its type in the summary', () => {
    expect(classInput('ClassValue')).toMatchObject({
      type: { name: 'string' },
      table: { type: { summary: 'ClassValue' } },
    });
  });

  it('offers a class of a set of names as the set', () => {
    expect(classInput("'compact' | 'wide'").type).toEqual({
      name: 'enum',
      value: ['compact', 'wide'],
    });
  });
});

const shownDefault = (classBody: string, topLevel = '') => {
  const component = componentIn(`
    import { Component, Input, computed } from '@angular/core';

    ${topLevel}

    @Component({ selector: 'sb-probe', template: '' })
    export class ProbeComponent {
      ${classBody}
    }
  `);
  const argTypes = extractArgTypesFromData(component, {
    metadataJson: undefined,
    propsTable: 'all',
  });
  return argTypes.value.table?.defaultValue?.summary;
};

describe('literal initializers reach the default column', () => {
  it('keeps a single-quoted string, without its quotes', () => {
    expect(shownDefault(`@Input() value = 'primary';`)).toBe('primary');
  });

  it('keeps a double-quoted string, without its quotes', () => {
    expect(shownDefault(`@Input() value = "start";`)).toBe('start');
  });

  it('keeps an interpolation-free template, without its delimiters', () => {
    expect(shownDefault(`@Input() value = \`start\`;`)).toBe('start');
  });

  it('keeps a number', () => {
    expect(shownDefault(`@Input() value = 42;`)).toBe(42);
  });

  it('keeps a negated number', () => {
    expect(shownDefault(`@Input() value = -1;`)).toBe(-1);
  });

  it('keeps a boolean', () => {
    expect(shownDefault(`@Input() value = false;`)).toBe(false);
  });

  it('keeps a scientific-notation number, as its numeric value', () => {
    expect(shownDefault(`@Input() value = 1e3;`)).toBe(1000);
  });

  it('keeps a negative scientific-notation number', () => {
    expect(shownDefault(`@Input() value = -1.5e-3;`)).toBe(-0.0015);
  });

  it('keeps a negative bigint in source form', () => {
    expect(shownDefault(`@Input() value = -42n;`)).toBe('-42n');
  });

  it('keeps a hex number', () => {
    expect(shownDefault(`@Input() value = 0xFF;`)).toBe(255);
  });

  it('keeps a binary number', () => {
    expect(shownDefault(`@Input() value = 0b101;`)).toBe(5);
  });

  it('keeps a number with numeric separators, as its source spelling', () => {
    expect(shownDefault(`@Input() value = 1_000;`)).toBe('1_000');
  });

  it('keeps a unary-plus number', () => {
    expect(shownDefault(`@Input() value = +1;`)).toBe(1);
  });

  it('keeps an enum member reference', () => {
    expect(shownDefault(`@Input() value = Foo.Bar;`, `export enum Foo { Bar = 'bar' }`)).toBe(
      'Foo.Bar'
    );
  });

  it('keeps an empty array literal', () => {
    expect(shownDefault(`@Input() value = [];`)).toBe('[]');
  });

  it('keeps a simple object literal', () => {
    expect(shownDefault(`@Input() value = { a: 1 };`)).toBe('{ a: 1 }');
  });

  it('keeps an object literal whose string value spells `this`', () => {
    expect(shownDefault(`@Input() value = { hint: 'do this now' };`)).toBe(
      "{ hint: 'do this now' }"
    );
  });

  it('keeps an object literal whose string value spells `new`', () => {
    expect(shownDefault(`@Input() value = { label: 'Create new item' };`)).toBe(
      "{ label: 'Create new item' }"
    );
  });

  it('keeps an array literal whose string element contains parens', () => {
    expect(shownDefault(`@Input() value = ['(none)', 'all'];`)).toBe("['(none)', 'all']");
  });

  it('keeps recursively literal arrays and objects', () => {
    expect(
      shownDefault(
        `@Input() value = { tones: [Tone.Primary, { label: 'ready', enabled: true }] };`,
        `enum Tone { Primary = 'primary' }`
      )
    ).toBe("{ tones: [Tone.Primary, { label: 'ready', enabled: true }] }");
  });

  it('shows the literal inside type-only wrappers', () => {
    expect(shownDefault(`@Input() value = ('ready' as const)!;`)).toBe('ready');
  });

  it.each(['false', 'null', 'undefined'])('keeps the string literal %j as a string', (value) => {
    expect(shownDefault(`@Input() value: '${value}' = "${value}";`)).toBe(value);
  });
});

describe('non-literal initializers are hidden from the default column', () => {
  it('hides an object literal that spreads a runtime value', () => {
    expect(shownDefault(`@Input() value = { ...defaults };`, `const defaults = { a: 1 };`)).toBe(
      undefined
    );
  });

  it('hides an object literal with a shorthand property naming a constant', () => {
    expect(shownDefault(`@Input() value = { option };`, `const option = 1;`)).toBe(undefined);
  });

  it('hides an object literal with a computed key', () => {
    expect(
      shownDefault(`@Input() value = { [key]: 1 };`, `const key = 'a'; const value2 = 1;`)
    ).toBe(undefined);
  });

  it('hides an array literal whose element only names a constant', () => {
    expect(shownDefault(`@Input() value = [DEFAULT];`, `const DEFAULT = 1;`)).toBe(undefined);
  });

  it('hides a `this.` reference instead of printing its source', () => {
    expect(
      shownDefault(`
        private _config = { variant: 'primary' };

        @Input() value = this._config.variant;
      `)
    ).toBeUndefined();
  });

  it('hides a call expression', () => {
    expect(
      shownDefault(
        `@Input() value = injectBrnDialogDefaultOptions();`,
        `export const injectBrnDialogDefaultOptions = () => ({ closeDelay: 0 });`
      )
    ).toBeUndefined();
  });

  it('hides a `computed(...)` value', () => {
    expect(shownDefault(`@Input() value = computed(() => false);`)).toBeUndefined();
  });

  it('hides a `new` expression', () => {
    expect(shownDefault(`@Input() value = new Map<string, string>();`)).toBeUndefined();
  });

  it('hides an interpolated template literal', () => {
    expect(
      shownDefault(`@Input() value = \`item-\${nextId++}\`;`, `let nextId = 0;`)
    ).toBeUndefined();
  });

  it('hides a bare identifier that only names a constant', () => {
    expect(
      shownDefault(
        `@Input() value = DEFAULT_ORIENTATION;`,
        `const DEFAULT_ORIENTATION = 'horizontal';`
      )
    ).toBeUndefined();
  });

  it('hides a shadowed undefined identifier', () => {
    expect(
      shownDefault(
        `@Input() value = undefined;`,
        `const undefined = runtime(); const runtime = () => 7;`
      )
    ).toBeUndefined();
  });

  it('hides an arbitrary dotted value and logs its source', () => {
    const component = componentIn(`
      import { Component, Input } from '@angular/core';

      const settings = { orientation: 'horizontal' };

      @Component({ selector: 'sb-probe', template: '' })
      export class ProbeComponent {
        @Input() value = settings.orientation;
      }
    `);
    const debug = vi.fn();
    const argTypes = extractArgTypesFromData(component, {
      metadataJson: undefined,
      propsTable: 'all',
      logger: { debug, warn: vi.fn() },
    });

    expect(argTypes.value.table?.defaultValue?.summary).toBeUndefined();
    expect(debug).toHaveBeenCalledWith(
      "value: non-literal default 'settings.orientation' not shown"
    );
  });
});

describe('authored default tags', () => {
  it('lets a camel-case @defaultValue tag stand in for a hidden initializer', () => {
    expect(
      shownDefault(
        `
        /** @defaultValue 'horizontal' */
        @Input() value = DEFAULT_ORIENTATION;
      `,
        `const DEFAULT_ORIENTATION = 'horizontal';`
      )
    ).toBe('horizontal');
  });

  it('lets an authored @default tag win over a literal initializer', () => {
    expect(
      shownDefault(`
        /** @default 'horizontal' */
        @Input() value = 'vertical';
      `)
    ).toBe('horizontal');
  });
});

const argTypesOf = (classBody: string) => {
  const component = componentIn(`
    import { Component, Input, input, output } from '@angular/core';

    @Component({ selector: 'sb-probe', template: '' })
    export class ProbeComponent {
      ${classBody}
    }
  `);
  return extractArgTypesFromData(component, { metadataJson: undefined, propsTable: 'all' });
};

/**
 * Where the required flag lives, which is the whole of this defect.
 *
 * Every consumer - the props table badge and its sort order, the generated dummy args, the
 * `apiDescription` an agent reads - takes it from `type.required`, the field `SBBaseType` declares.
 * Recording it anywhere else documents nothing, so `table.type` must stay free of it.
 */
describe('the required flag', () => {
  it('marks a signal input declared with `input.required`', () => {
    expect(argTypesOf(`value = input.required<string>();`).value.type).toEqual({
      name: 'string',
      required: true,
    });
  });

  it('marks a decorator input with no initializer', () => {
    expect(argTypesOf(`@Input() value!: string;`).value.type).toEqual({
      name: 'string',
      required: true,
    });
  });

  it('says nothing about a defaulted signal input', () => {
    expect(argTypesOf(`value = input('');`).value.type).toEqual({ name: 'string' });
  });

  it('says nothing about a defaulted decorator input', () => {
    expect(argTypesOf(`@Input() value = 'primary';`).value.type).toEqual({ name: 'string' });
  });

  it('says nothing about an optional input', () => {
    expect(argTypesOf(`@Input() value?: string;`).value.type).toEqual({ name: 'string' });
  });

  it('says nothing about an output, which a parent is never obliged to bind', () => {
    expect(argTypesOf(`toggled = output<boolean>();`).toggled.type).toEqual({
      name: 'other',
      value: 'void',
    });
  });

  it('says nothing about a plain property, which a parent cannot bind at all', () => {
    expect(argTypesOf(`value!: string;`).value.type).toEqual({ name: 'string' });
  });

  it('leaves `table.type` carrying the summary alone', () => {
    const table = argTypesOf(`value = input.required<string>();`).value.table;
    expect(table?.type).toEqual({ summary: 'string' });
  });
});

/**
 * The `table.type.detail` text a live analyzer context produces for named types, and its absence —
 * absent, never empty — everywhere else. The sources go through the real analyzer so the detail and
 * the summary it rides beside cannot drift apart.
 */

/**
 * The `table.type.detail` text a live analyzer context produces for named types, and its absence —
 * absent, never empty — everywhere else. The sources go through the real analyzer so the detail and
 * the summary it rides beside cannot drift apart.
 */
describe('named-type table detail', () => {
  const TYPES_FILE = `
    /** A user of the probe. */
    export interface User {
      /** The display name. */
      name: string;
      age: number;
    }

    export enum Color {
      Red = 'red',
      Green = 'green',
    }

    export type ScalarId = string;

    export interface TreeNode {
      parent?: TreeNode;
      label: string;
    }

    export interface WithAddress {
      home: Address;
    }

    export interface Address {
      street: string;
    }

    export type ColorAlias = Color;

    export type CycleA = CycleB;
    export type CycleB = CycleA;
  `;

  // The names `types.ts` exports, imported the way a compiling component imports them; a bare type
  // name only resolves inside the scope that can see it.
  const TYPES_IMPORT = `import { User, Color, ColorAlias, TreeNode, WithAddress, ScalarId, CycleA } from './types.ts';`;

  const argTypesWithDetail = (
    classBody: string,
    extraFiles: Record<string, string> = { 'types.ts': TYPES_FILE },
    imports: string = TYPES_IMPORT
  ) => {
    const { meta, context } = analyzeForExtraction(
      `
        import { Component, Input } from '@angular/core';

        ${imports}

        @Component({ selector: 'sb-probe', template: '' })
        export class ProbeComponent {
          ${classBody}
        }
      `,
      extraFiles
    );
    const component = meta.components[0];
    if (!component) {
      throw new Error('expected exactly one component');
    }
    return extractArgTypesFromData(component, {
      metadataJson: meta,
      propsTable: 'all',
      context,
    });
  };

  it('expands a cross-file interface to its property lines', () => {
    expect(argTypesWithDetail(`@Input() user!: User;`).user.table?.type).toEqual({
      summary: 'User',
      detail: 'User {\n  name: string — The display name.\n  age: number\n}',
    });
  });

  it('expands an enum to its member lines with their values', () => {
    const arg = argTypesWithDetail(`@Input() status!: Color;`).status;
    expect(arg.table?.type).toEqual({
      summary: 'Color',
      detail: "Color {\n  Red = 'red'\n  Green = 'green'\n}",
    });
    // The detail rides beside a moved-on sbType, never instead of it.
    expect(arg.type).toEqual({ name: 'enum', value: ['red', 'green'], required: true });
  });

  it('expands a same-file object-shape alias', () => {
    const { meta, context } = analyzeForExtraction(`
      import { Component, Input } from '@angular/core';

      type Config = { debug: boolean };

      @Component({ selector: 'sb-probe', template: '' })
      export class ProbeComponent {
        @Input() config!: Config;
      }
    `);
    const component = meta.components[0];
    if (!component) {
      throw new Error('expected exactly one component');
    }
    expect(
      extractArgTypesFromData(component, { metadataJson: meta, propsTable: 'all', context }).config
        .table?.type
    ).toEqual({
      summary: 'Config',
      detail: 'Config {\n  debug: boolean\n}',
    });
  });

  it('walks an alias chain to the object or enum it names', () => {
    expect(argTypesWithDetail(`@Input() status!: ColorAlias;`).status.table?.type).toEqual({
      summary: 'ColorAlias',
      detail: "ColorAlias {\n  Red = 'red'\n  Green = 'green'\n}",
    });
  });

  it('expands a self-referential interface one hop, not recursively', () => {
    expect(argTypesWithDetail(`@Input() tree!: TreeNode;`).tree.table?.type).toEqual({
      summary: 'TreeNode',
      detail: 'TreeNode {\n  parent?: TreeNode\n  label: string\n}',
    });
  });

  it('renders a member reference as its text form, never expanding the second hop', () => {
    expect(argTypesWithDetail(`@Input() contact!: WithAddress;`).contact.table?.type).toEqual({
      summary: 'WithAddress',
      detail: 'WithAddress {\n  home: Address\n}',
    });
  });

  it('renders an optional property with its question mark', () => {
    const { meta, context } = analyzeForExtraction(`
      import { Component, Input } from '@angular/core';

      interface Loose {
        name?: string;
      }

      @Component({ selector: 'sb-probe', template: '' })
      export class ProbeComponent {
        @Input() loose!: Loose;
      }
    `);
    const component = meta.components[0];
    if (!component) {
      throw new Error('expected exactly one component');
    }
    expect(
      extractArgTypesFromData(component, { metadataJson: meta, propsTable: 'all', context }).loose
        .table?.type
    ).toEqual({
      summary: 'Loose',
      detail: 'Loose {\n  name?: string\n}',
    });
  });

  it('gives up on a cyclic alias chain instead of hanging', () => {
    const arg = argTypesWithDetail(`@Input() value!: CycleA;`).value;
    expect(arg.table?.type).toEqual({ summary: 'CycleA' });
    expect(arg.type).toEqual({ name: 'other', value: 'empty-enum', required: true });
  });

  it('caps at twenty lines and counts the rest', () => {
    const members = Array.from({ length: 25 }, (_, index) => `field${index + 1}: string;`).join(
      '\n'
    );
    const typeTable = argTypesWithDetail(
      `@Input() wide!: Wide;`,
      {
        'types.ts': `export interface Wide {\n${members}\n}`,
      },
      `import { Wide } from './types.ts';`
    ).wide.table?.type;
    const detail = typeTable?.detail;
    expect(detail).toBeDefined();
    // Header + 20 member lines + the count line + the closing brace.
    const lines = detail!.split('\n');
    expect(lines).toHaveLength(23);
    expect(lines[0]).toBe('Wide {');
    expect(lines.at(-1)).toBe('}');
    expect(lines.at(-2)).toBe('… 5 more');
    expect(lines.at(-3)).toBe('  field20: string');
  });

  it('keeps scalar aliases, unions, and functions flat', () => {
    for (const [body, name, summary, sbType] of [
      [`@Input() id!: ScalarId;`, 'id', 'ScalarId', { name: 'other', value: 'empty-enum' }],
      [
        `@Input() tone!: 'info' | 'warn';`,
        'tone',
        `"info" | "warn"`,
        { name: 'enum', value: ['info', 'warn'] },
      ],
      [`@Input() pick!: (a: string) => void;`, 'pick', '(a: string) => void', { name: 'function' }],
    ] as const) {
      const arg = argTypesWithDetail(body)[name];
      expect(arg.table?.type).toEqual({ summary });
      // Every case declares its input with `!`, so requiredness rides along untouched.
      expect(arg.type).toEqual({ ...sbType, required: true });
    }
  });

  it('keeps lib and node_modules declarations flat', () => {
    const args = argTypesWithDetail(
      `
        @Input() when!: Date;
        @Input() zone!: NgZone;
      `,
      {},
      `import { NgZone } from '@angular/core';`
    );
    expect(args.when.table?.type).toEqual({ summary: 'Date' });
    expect(args.zone.table?.type).toEqual({ summary: 'NgZone' });
    expect(args.when.type).toEqual({ name: 'other', value: 'empty-enum', required: true });
  });

  it('omits the detail key entirely when no expansion applies', () => {
    const table = argTypesWithDetail(`@Input() id!: ScalarId;`).id.table?.type;
    expect(table).toEqual({ summary: 'ScalarId' });
    expect('detail' in (table ?? {})).toBe(false);
  });

  it('produces no detail without a live analyzer context', () => {
    const { meta } = analyzeForExtraction(
      `
        import { Component, Input } from '@angular/core';

        ${TYPES_IMPORT}

        @Component({ selector: 'sb-probe', template: '' })
        export class ProbeComponent {
          @Input() user!: User;
        }
      `,
      { 'types.ts': TYPES_FILE }
    );
    const component = meta.components[0];
    if (!component) {
      throw new Error('expected exactly one component');
    }
    // The same metadata without the context — a stubbed analyzer's call — stays flat.
    expect(
      extractArgTypesFromData(component, { metadataJson: meta, propsTable: 'all' }).user.table?.type
    ).toEqual({ summary: 'User' });
  });
});

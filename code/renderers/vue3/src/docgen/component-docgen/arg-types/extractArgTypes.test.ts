import type { Mock } from 'vitest';
import { beforeEach, describe, expect, it, vi, vitest } from 'vitest';

import { extractComponentProps, hasDocgen } from 'storybook/internal/docs-tools';
import { inferControls } from 'storybook/internal/preview-api';

import {
  convertVueComponentMetaProp,
  extractArgTypes,
  extractFromVueComponentMeta,
} from './extractArgTypes.ts';
import type { VueDocgenInfoEntry } from '../../../types.ts';

vitest.mock('storybook/internal/docs-tools', async (importOriginal) => {
  const module: Record<string, unknown> = await importOriginal();
  return {
    ...module,
    extractComponentProps: vi.fn(),
    hasDocgen: vi.fn(),
  };
});

// What each engine extracts from a real component is recorded per fixture in
// @storybook/docgen-harness, which runs both Vue docgen pipelines end to end. Only the
// docgen-less guard is unit-tested here, because no fixture can produce it. The TSX slot and
// dynamic-slot-name tests below pin the argTypes contract with synthetic meta so each case
// only states its actual inputs (see the tsx/template fixtures in the harness for the
// end-to-end equivalent).
describe('extractArgTypes', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('should return null if component does not contain docs', () => {
    (hasDocgen as unknown as Mock).mockReturnValueOnce(false);
    (extractComponentProps as Mock).mockReturnValueOnce([] as any);

    expect(extractArgTypes({} as any)).toBeNull();
  });

  it('should pass the named-type resolver only to the vue-component-meta extraction', () => {
    (hasDocgen as unknown as Mock).mockReturnValue(true);
    const propMeta = {
      name: 'user',
      type: 'User | undefined',
      required: false,
      schema: { kind: 'object', type: 'User' },
      description: '',
      tags: [],
    } as unknown as VueDocgenInfoEntry<'vue-component-meta', 'props'>;
    (extractComponentProps as Mock).mockImplementation((_component: unknown, section: string) =>
      section === 'props' ? [{ docgenInfo: propMeta }] : []
    );
    const resolveNamedTypeDetail = vi.fn(() => 'User {\n  name: string\n}');

    const argTypes = extractArgTypes(
      { __docgenInfo: { props: [propMeta], exposed: [] } } as any,
      resolveNamedTypeDetail
    );

    expect(resolveNamedTypeDetail).toHaveBeenCalledWith('User');
    expect(argTypes?.user?.table?.type).toEqual({
      summary: 'User',
      detail: 'User {\n  name: string\n}',
    });
  });

  it('should key a folded dynamic slot argType by its resolved fallback name', () => {
    (hasDocgen as unknown as Mock).mockReturnValue(true);
    // mergeTemplateSlots has already folded `slotName ?? 'default'` to `default` upstream
    const slotMeta = {
      name: 'default',
      description: '',
    } as unknown as VueDocgenInfoEntry<'vue-docgen-api', 'slots'>;
    (extractComponentProps as Mock).mockImplementation((_component: unknown, section: string) =>
      section === 'slots' ? [{ docgenInfo: slotMeta, propDef: { defaultValue: undefined } }] : []
    );

    const argTypes = extractArgTypes({ __docgenInfo: { slots: [slotMeta] } } as any);

    expect(Object.keys(argTypes ?? {})).toEqual(['default']);
    expect(argTypes?.default).toMatchObject({ name: 'default', table: { category: 'slots' } });
  });

  it('should emit no slot argType when a dynamic name was skipped upstream', () => {
    (hasDocgen as unknown as Mock).mockReturnValue(true);
    // mergeTemplateSlots drops unresolvable dynamic names, so no slot entry reaches conversion
    (extractComponentProps as Mock).mockImplementation(() => []);

    const argTypes = extractArgTypes({ __docgenInfo: { slots: [] } } as any);

    expect(argTypes).toEqual({});
  });

  it('should not invoke the named-type resolver for the legacy vue-docgen-api extraction', () => {
    (hasDocgen as unknown as Mock).mockReturnValue(true);
    const doc = {
      name: 'user',
      type: { name: 'string' },
      required: false,
      description: '',
    } as unknown as VueDocgenInfoEntry<'vue-docgen-api', 'props'>;
    (extractComponentProps as Mock).mockImplementation((_component: unknown, section: string) =>
      section === 'props' ? [{ docgenInfo: doc, propDef: { defaultValue: undefined } }] : []
    );
    const resolveNamedTypeDetail = vi.fn(() => 'should never be used');

    const argTypes = extractArgTypes(
      { __docgenInfo: { props: [doc] } } as any,
      resolveNamedTypeDetail
    );

    expect(resolveNamedTypeDetail).not.toHaveBeenCalled();
    expect(argTypes?.user?.table?.type).toEqual({ summary: 'string' });
  });

  it('should turn typed tsx slot metadata into slots-category argTypes', () => {
    (hasDocgen as unknown as Mock).mockReturnValue(true);
    // Metadata shape as vue-component-meta emits it for a .tsx
    // `slots: Object as SlotsType<{ /** ... */ default?: { content: string } }>` option
    // (recorded from direct invocation), flowing through the docgen-server path.
    const slotMeta = {
      name: 'default',
      type: '[] | [{ content: string; } | undefined]',
      description: 'The content rendered inside the card.',
      tags: [],
      schema: '{ content: string; }',
      declarations: [],
    } as unknown as VueDocgenInfoEntry<'vue-component-meta', 'slots'>;
    (extractComponentProps as Mock).mockImplementation((_component: unknown, section: string) =>
      section === 'slots' ? [{ docgenInfo: slotMeta }] : []
    );

    const argTypes = extractArgTypes({
      __docgenInfo: { props: [], events: [], slots: [slotMeta], exposed: [] },
    } as any);

    expect(argTypes?.default).toEqual({
      name: 'default',
      description: 'The content rendered inside the card.',
      type: { name: 'other', value: '[] | [{ content: string; } | undefined]' },
      table: {
        type: { summary: '[] | [{ content: string; }]' },
        category: 'slots',
      },
    });
  });

  it('should keep untyped tsx slot usage out of the argTypes', () => {
    (hasDocgen as unknown as Mock).mockReturnValue(true);
    // Untyped TSX components (useSlots()/context slots) extract no slot metadata at all,
    // so the docgen carries an empty slots section - no phantom entries may appear.
    const propMeta = {
      name: 'label',
      type: 'string | undefined',
      required: false,
      schema: 'string',
      description: '',
      tags: [],
    } as unknown as VueDocgenInfoEntry<'vue-component-meta', 'props'>;
    (extractComponentProps as Mock).mockImplementation((_component: unknown, section: string) =>
      section === 'props' ? [{ docgenInfo: propMeta }] : []
    );

    const argTypes = extractArgTypes({
      __docgenInfo: { props: [propMeta], events: [], slots: [], exposed: [] },
    } as any);

    expect(Object.keys(argTypes ?? {})).toEqual(['label']);
    expect(argTypes?.label?.table?.category).toBe('props');
  });
});

describe('extractFromVueComponentMeta named-type detail', () => {
  const propInfo = {
    name: 'user',
    type: 'User | undefined',
    required: false,
    schema: { kind: 'object', type: 'User' },
    description: '',
    tags: [],
  } as unknown as VueDocgenInfoEntry<'vue-component-meta', 'props'>;

  it('should emit the resolver text as table.type.detail alongside the summary', () => {
    const argType = extractFromVueComponentMeta(
      propInfo,
      'props',
      () => 'User {\n  name: string\n}'
    );

    expect(argType?.table?.type).toEqual({ summary: 'User', detail: 'User {\n  name: string\n}' });
  });

  it('should leave the detail key absent when the resolver returns undefined', () => {
    const argType = extractFromVueComponentMeta(propInfo, 'props', () => undefined);

    expect(argType?.table?.type).toEqual({ summary: 'User' });
  });

  it('should leave the table untouched when no resolver is injected (legacy path)', () => {
    const argType = extractFromVueComponentMeta(propInfo, 'props');

    expect(argType?.table?.type).toEqual({ summary: 'User' });
  });

  it('should never resolve details for events and other non-prop sections', () => {
    const eventInfo = {
      name: 'change',
      type: 'User',
    } as unknown as VueDocgenInfoEntry<'vue-component-meta', 'events'>;
    const resolveNamedTypeDetail = vi.fn(() => 'should never be used');

    extractFromVueComponentMeta(eventInfo, 'events', resolveNamedTypeDetail);

    expect(resolveNamedTypeDetail).not.toHaveBeenCalled();
  });
});

describe('convertVueComponentMetaProp', () => {
  it('should convert a literal union schema to an enum sbType with its values', () => {
    expect(
      convertVueComponentMetaProp({
        type: '"small" | "medium" | "large"',
        required: true,
        schema: {
          kind: 'enum',
          type: '"small" | "medium" | "large"',
          schema: ['"small"', '"medium"', '"large"'],
        },
      })
    ).toEqual({ name: 'enum', value: ['small', 'medium', 'large'], required: true });
  });

  it('should convert a literal union that may also be null to an enum sbType of its literals', () => {
    expect(
      convertVueComponentMetaProp({
        type: '"default" | "outline" | null | undefined',
        required: false,
        schema: {
          kind: 'enum',
          type: '"default" | "outline" | null | undefined',
          schema: ['undefined', 'null', '"default"', '"outline"'],
        },
      })
    ).toEqual({ name: 'enum', value: ['default', 'outline'], required: false });
  });

  it('should convert a boolean that may also be null to a boolean sbType', () => {
    expect(
      convertVueComponentMetaProp({
        type: 'boolean | null | undefined',
        required: false,
        schema: {
          kind: 'enum',
          type: 'boolean | null | undefined',
          schema: ['undefined', 'null', 'false', 'true'],
        },
      })
    ).toEqual({ name: 'boolean', required: false });
  });

  it('should convert TS enum members to an enum sbType of their runtime values', () => {
    expect(
      convertVueComponentMetaProp({
        type: 'Severity',
        required: true,
        schema: {
          kind: 'enum',
          type: 'Severity',
          schema: [
            { kind: 'literal', type: 'Severity.Info', value: '"info"' },
            { kind: 'literal', type: 'Severity.Warning', value: '"warning"' },
            { kind: 'literal', type: 'Severity.Error', value: '"error"' },
          ],
        },
      })
    ).toEqual({ name: 'enum', value: ['info', 'warning', 'error'], required: true });
  });

  it('should keep numeric TS enum members numeric', () => {
    expect(
      convertVueComponentMetaProp({
        type: 'Level | undefined',
        required: false,
        schema: {
          kind: 'enum',
          type: 'Level | undefined',
          schema: [
            'undefined',
            { kind: 'literal', type: 'Level.Low', value: '0' },
            { kind: 'literal', type: 'Level.High', value: '1' },
          ],
        },
      })
    ).toEqual({ name: 'enum', value: [0, 1], required: false });
  });

  it('should convert a union mixing TS enum members and string literals', () => {
    expect(
      convertVueComponentMetaProp({
        type: 'Severity | "custom"',
        required: true,
        schema: {
          kind: 'enum',
          type: 'Severity | "custom"',
          schema: [{ kind: 'literal', type: 'Severity.Info', value: '"info"' }, '"custom"'],
        },
      })
    ).toEqual({ name: 'enum', value: ['info', 'custom'], required: true });
  });

  it('should not convert qualified type names that stand for no value', () => {
    // "typeof Config.alpha" stringifies with a dot but carries nothing selectable;
    // an enum sbType would make Controls inject that name verbatim
    expect(
      convertVueComponentMetaProp({
        type: 'typeof Config.alpha | typeof Config.beta',
        required: true,
        schema: {
          kind: 'enum',
          type: 'typeof Config.alpha | typeof Config.beta',
          schema: ['typeof Config.alpha', 'typeof Config.beta'],
        },
      })
    ).toEqual({
      name: 'other',
      value: 'typeof Config.alpha | typeof Config.beta',
      required: true,
    });
  });
});

describe('extractFromVueComponentMeta', () => {
  const globalProp = (name: string, type: string) =>
    ({
      name,
      global: true,
      type,
      schema: type,
      required: false,
      description: '',
      tags: [],
    }) as unknown as VueDocgenInfoEntry<'vue-component-meta', 'props'>;

  // `ClassValue` as vue-component-meta gives it: a union, which Controls offers as an object.
  const classValue = {
    ...globalProp('class', 'ClassValue'),
    schema: {
      kind: 'enum',
      type: 'ClassValue',
      schema: [
        'undefined',
        'string',
        'number',
        'false',
        'true',
        { kind: 'array', type: 'ClassValue[]', schema: [] },
        { kind: 'object', type: 'Record<string, any>', schema: {} },
      ],
    },
  } as unknown as VueDocgenInfoEntry<'vue-component-meta', 'props'>;

  it('keeps a class the component declares, which vue-component-meta calls global, as text', () => {
    expect(extractFromVueComponentMeta(classValue, 'props')).toMatchObject({
      name: 'class',
      type: { name: 'string' },
      table: { type: { summary: 'ClassValue' } },
    });
  });

  it('offers a class of a set of names as the set', () => {
    const names = {
      ...globalProp('class', '"compact" | "wide"'),
      schema: { kind: 'enum', type: '"compact" | "wide"', schema: ['"compact"', '"wide"'] },
    } as unknown as VueDocgenInfoEntry<'vue-component-meta', 'props'>;

    expect(extractFromVueComponentMeta(names, 'props')?.type).toMatchObject({
      name: 'enum',
      value: ['compact', 'wide'],
    });
  });

  it("leaves out Vue's own global props, a class or style typed unknown among them", () => {
    expect(extractFromVueComponentMeta(globalProp('class', 'unknown'), 'props')).toBeUndefined();
    expect(extractFromVueComponentMeta(globalProp('style', 'unknown'), 'props')).toBeUndefined();
    expect(
      extractFromVueComponentMeta(globalProp('key', 'PropertyKey | undefined'), 'props')
    ).toBeUndefined();
  });

  const propInfo = (overrides: Record<string, unknown>) =>
    ({
      name: 'severity',
      global: false,
      description: '',
      tags: [],
      required: true,
      ...overrides,
    }) as any;

  it('lists the values of a prop that may also be null without null, as they are offered', () => {
    const argType = extractFromVueComponentMeta(
      propInfo({
        name: 'variant',
        required: false,
        type: '"default" | "outline" | null | undefined',
        schema: {
          kind: 'enum',
          type: '"default" | "outline" | null | undefined',
          schema: ['undefined', 'null', '"default"', '"outline"'],
        },
      }),
      'props'
    );

    expect(argType).toMatchObject({
      type: { name: 'enum', value: ['default', 'outline'] },
      table: { type: { summary: '"default" | "outline"' } },
    });
  });

  it('lists a boolean that may also be null as a boolean', () => {
    const argType = extractFromVueComponentMeta(
      propInfo({
        name: 'open',
        required: false,
        type: 'boolean | null | undefined',
        schema: {
          kind: 'enum',
          type: 'boolean | null | undefined',
          schema: ['undefined', 'null', 'false', 'true'],
        },
      }),
      'props'
    );

    expect(argType).toMatchObject({
      type: { name: 'boolean' },
      table: { type: { summary: 'boolean' } },
    });
  });

  it('keeps null in the type of a prop whose control cannot leave it out', () => {
    const argType = extractFromVueComponentMeta(
      propInfo({
        name: 'count',
        required: false,
        type: 'number | null | undefined',
        schema: {
          kind: 'enum',
          type: 'number | null | undefined',
          schema: ['undefined', 'null', 'number'],
        },
      }),
      'props'
    );

    expect(argType?.table?.type?.summary).toBe('number | null');
  });

  it('should label TS enum options with the member names they are written as', () => {
    const argType = extractFromVueComponentMeta(
      propInfo({
        type: 'Severity',
        schema: {
          kind: 'enum',
          type: 'Severity',
          schema: [
            { kind: 'literal', type: 'Severity.Info', value: '"info"' },
            { kind: 'literal', type: 'Severity.Warning', value: '"warning"' },
          ],
        },
      }),
      'props'
    );

    expect(argType).toMatchObject({
      type: { name: 'enum', value: ['info', 'warning'] },
      options: ['info', 'warning'],
      control: { labels: { info: 'Severity.Info', warning: 'Severity.Warning' } },
      // the docs table documents the enum, not the values behind it
      table: { type: { summary: 'Severity' } },
    });
  });

  it('should hand Controls a labelled option set once inferControls has run', () => {
    // the labels are only useful if they survive next to the control type inferControls picks,
    // which is what lets a TS enum reach the same radio/select treatment as a literal union
    const argType = extractFromVueComponentMeta(
      propInfo({
        type: 'Severity',
        schema: {
          kind: 'enum',
          type: 'Severity',
          schema: [
            { kind: 'literal', type: 'Severity.Info', value: '"info"' },
            { kind: 'literal', type: 'Severity.Warning', value: '"warning"' },
          ],
        },
      }),
      'props'
    );

    const inferred = inferControls({
      argTypes: { severity: argType } as any,
      parameters: { __isArgsStory: true } as any,
    });

    expect(inferred.severity).toMatchObject({
      control: {
        type: 'radio',
        labels: { info: 'Severity.Info', warning: 'Severity.Warning' },
      },
      options: ['info', 'warning'],
    });
  });

  it('should leave a plain literal union unlabelled', () => {
    const argType = extractFromVueComponentMeta(
      propInfo({
        name: 'size',
        type: '"small" | "large"',
        schema: { kind: 'enum', type: '"small" | "large"', schema: ['"small"', '"large"'] },
      }),
      'props'
    );

    expect(argType).toEqual({
      name: 'size',
      description: '',
      type: { name: 'enum', value: ['small', 'large'], required: true },
      table: {
        type: { summary: '"small" | "large"' },
        defaultValue: undefined,
        category: 'props',
      },
    });
  });
});

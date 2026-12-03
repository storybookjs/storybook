import type { IndexEntry } from 'storybook/internal/types';

import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { vol } from 'memfs';

import type { AngularClassMeta, AngularComponentMetaResult } from '@storybook/angular-cm';
import type { AngularComponentMetaSource, BuildDocgenContext } from './build-docgen.ts';
import { buildDocgenPayload } from './build-docgen.ts';

vi.mock('node:fs', { spy: true });

beforeEach(async () => {
  vol.reset();
  const memfs = await vi.importActual<typeof import('memfs')>('memfs');
  const realFs = await vi.importActual<typeof import('node:fs')>('node:fs');
  // memfs supplies the story files the tests write; every other module the resolver reaches is a
  // fixture on disk.
  vi.mocked(readFileSync).mockImplementation(((
    path: Parameters<typeof readFileSync>[0],
    ...rest
  ) =>
    vol.existsSync(path as string)
      ? (memfs.fs.readFileSync as typeof readFileSync)(path, ...rest)
      : realFs.readFileSync(path, ...rest)) as typeof readFileSync);
});

afterEach(() => {
  vi.restoreAllMocks();
});

// The story files sit in the fixtures directory next to the component modules they import, because
// module resolution reads the real filesystem; only the story files' contents come from memfs.
const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '__testfixtures__');
const STORY_PATH = join(FIXTURES, 'button.stories.ts');
const COMPONENT_PATH = join(FIXTURES, 'button.component.ts');
// How a payload names a file: like the story index, never as a path on this machine.
const projectPath = (file: string) => `./${relative(process.cwd(), file).replaceAll('\\', '/')}`;

const entry: IndexEntry = {
  id: 'button--default',
  name: 'Default',
  title: 'Button',
  type: 'story',
  subtype: 'story',
  // The story index writes `importPath` relative to the worker's cwd.
  importPath: relative(process.cwd(), STORY_PATH),
};

// The shared parsing module warns, and `vitest-setup.ts` fails the run on console.warn.
const logger = { warn: vi.fn(), debug: vi.fn() };

const givenStoryFile = (
  source = `
    import { ButtonComponent } from './button.component';
    export default { title: 'Button', component: ButtonComponent };
    export const Default = {};
  `
) => {
  vol.fromNestedJSON({ [STORY_PATH]: source });
};

const componentEntry = (overrides: Record<string, unknown> = {}): AngularClassMeta =>
  ({
    name: 'ButtonComponent',
    type: 'component',
    file: COMPONENT_PATH,
    description: 'Renders a button.',
    rawdescription: 'Renders a button.',
    propertiesClass: [],
    methodsClass: [],
    outputsClass: [],
    inputsClass: [
      {
        name: 'label',
        type: 'string',
        optional: false,
        initializer: { kind: 'literal', literalKind: 'string', text: "'Click me'" },
      },
    ],
    ...overrides,
  }) as unknown as AngularClassMeta;

const metaFor = (classMeta: AngularClassMeta): AngularComponentMetaResult =>
  ({ entry: classMeta, json: { components: [classMeta] } }) as AngularComponentMetaResult;

const managerReturning = (meta: AngularComponentMetaResult | undefined) => ({
  extractComponentMeta: vi.fn<AngularComponentMetaSource['extractComponentMeta']>(() => meta),
});

const context = (
  manager: AngularComponentMetaSource,
  options: BuildDocgenContext['options'] = { propsTable: 'all' }
): BuildDocgenContext => ({ manager, options, logger });

describe('buildDocgenPayload', () => {
  it('extracts argTypes from the analyzer and derives the snippet meta', () => {
    givenStoryFile();
    const classMeta = componentEntry();
    const manager = managerReturning(metaFor(classMeta));

    const payload = buildDocgenPayload({ entry }, context(manager));

    expect(manager.extractComponentMeta).toHaveBeenCalledExactlyOnceWith(COMPONENT_PATH, {
      exportName: 'ButtonComponent',
      localName: 'ButtonComponent',
    });
    expect(payload).toMatchObject({
      id: 'button',
      name: 'ButtonComponent',
      path: entry.importPath,
      renderer: 'angular',
      apiDescription: expect.stringContaining('export type ButtonComponentInputs = {'),
    });
    expect(payload?.argTypes?.label).toMatchObject({
      name: 'label',
      table: { category: 'inputs', defaultValue: { summary: 'Click me' } },
    });
    expect(payload?.angularComponentMeta).toEqual({
      name: 'ButtonComponent',
      selector: undefined,
      standalone: undefined,
      inputs: ['label'],
      outputs: [],
      enums: [],
    });
    expect(payload?.compodoc).toBeUndefined();
    expect(payload?.subcomponents).toBeUndefined();
    expect(payload?.error).toBeUndefined();
  });

  it.each([
    ['an explicit `standalone: true`', true, true],
    ['an explicit `standalone: false`', false, false],
    ['unreadable or missing standalone metadata', undefined, undefined],
  ])('preserves %s as the snippet meta standalone value', (_label, analyzerValue, expected) => {
    givenStoryFile();
    const manager = managerReturning(metaFor(componentEntry({ standalone: analyzerValue })));

    const payload = buildDocgenPayload({ entry }, context(manager));

    expect(payload?.angularComponentMeta?.standalone).toBe(expected);
  });

  it('reads the name, description and tags from the source, not from the analyzer', () => {
    givenStoryFile();
    const classMeta = componentEntry({
      name: 'AnalyzerName',
      description: 'Analyzer prose.',
      rawdescription: 'Analyzer prose.',
      jsdoctags: [{ tagName: { escapedText: 'summary' }, comment: 'Analyzer summary' }],
    });

    const payload = buildDocgenPayload({ entry }, context(managerReturning(metaFor(classMeta))));

    expect({
      name: payload?.name,
      description: payload?.description,
      summary: payload?.summary,
      jsDocTags: payload?.jsDocTags,
    }).toMatchInlineSnapshot(`
      {
        "description": "Renders with {@link IconButton} in prose.
      Use together with",
        "jsDocTags": {
          "deprecated": [
            "Use NewButton.",
          ],
          "example": [
            "<sb-button label="Save">
      Save
      </sb-button>",
          ],
          "see": [
            "ButtonGroup for accessibility.",
          ],
        },
        "name": "ButtonComponent",
        "summary": undefined,
      }
    `);
  });

  it('keeps the docs of the source when the analyzer has no metadata', () => {
    givenStoryFile();

    const payload = buildDocgenPayload({ entry }, context(managerReturning(undefined)));

    expect(payload?.error?.name).toBe('AngularComponentMetaNotFound');
    expect(payload?.description).toBe(
      'Renders with {@link IconButton} in prose.\nUse together with'
    );
  });

  describe('extraction rules on the analyzer path', () => {
    it('keeps plain-text comments intact where an HTML unwrapper would mangle them', () => {
      // `Array<string>` run through htmlToText loses `<string>`: a letter-opened angle bracket
      // reads as an HTML tag.
      givenStoryFile();
      const classMeta = componentEntry({
        inputsClass: [
          {
            name: 'items',
            type: 'string',
            optional: true,
            jsdoctags: [{ tagName: { escapedText: 'default' }, comment: '[] as Array<string>' }],
          },
        ],
      });

      const payload = buildDocgenPayload({ entry }, context(managerReturning(metaFor(classMeta))));

      expect(payload?.argTypes?.items?.table?.defaultValue).toEqual({
        summary: '[] as Array<string>',
      });
    });

    it('invents no defaults, types functions structurally, and surfaces prop JSDoc tags', () => {
      givenStoryFile();
      const classMeta = componentEntry({
        inputsClass: [
          { name: 'count', type: 'number', optional: true },
          { name: 'formatter', type: 'function', optional: false },
          {
            name: 'legend',
            type: 'string',
            optional: true,
            jsdoctags: [
              { tagName: { escapedText: 'deprecated' }, comment: 'Use `label` instead.' },
            ],
          },
        ],
      });

      const payload = buildDocgenPayload({ entry }, context(managerReturning(metaFor(classMeta))));

      expect(payload?.argTypes?.count?.table?.defaultValue).toEqual({ summary: undefined });
      expect(payload?.argTypes?.formatter?.type).toEqual({ name: 'function', required: true });
      expect(payload?.argTypes?.legend?.table?.jsDocTags).toEqual({
        deprecated: 'Use `label` instead.',
      });
    });
  });

  it('hands `propsTable` to the conversion', () => {
    givenStoryFile();
    const classMeta = componentEntry({
      propertiesClass: [
        { name: 'note', type: 'string', optional: false },
        { name: 'cdr', type: 'ChangeDetectorRef', optional: false, visibility: 'private' },
      ],
    });
    const argNames = (options: BuildDocgenContext['options']) =>
      Object.keys(
        buildDocgenPayload({ entry }, context(managerReturning(metaFor(classMeta)), options))
          ?.argTypes ?? {}
      );

    expect(argNames({ propsTable: 'all' })).toEqual(['note', 'cdr', 'label']);
    expect(argNames({ propsTable: 'api' })).toEqual(['note', 'label']);
    expect(argNames({ propsTable: 'inputs' })).toEqual(['label']);
  });

  describe('apiDescription', () => {
    // `line` is what marks the input/output pair as one `model()`, not two aliased members.
    const colorPicker = componentEntry({
      name: 'ColorPickerComponent',
      inputsClass: [
        {
          name: 'color',
          type: 'string',
          optional: true,
          line: 12,
          initializer: { kind: 'literal', literalKind: 'string', text: "'#345F92'" },
          rawdescription: 'The currently selected colour',
        },
      ],
      outputsClass: [{ name: 'color', type: 'string', line: 12 }],
      propertiesClass: [
        { name: 'cdr', type: 'ChangeDetectorRef', optional: false, visibility: 'private' },
      ],
    });

    it('documents the two-way binding and tags the payload with its renderer', () => {
      givenStoryFile();
      const manager = managerReturning(metaFor(colorPicker));

      const payload = buildDocgenPayload({ entry }, context(manager, { propsTable: 'api' }));

      expect(payload?.renderer).toBe('angular');
      expect(payload?.apiDescription?.split('\n')).toEqual([
        '## Inputs',
        '',
        '```',
        'export type ColorPickerComponentInputs = {',
        '  /**',
        '   * The currently selected colour',
        '   *',
        // The analyzer unquotes string defaults for the props table, and this reads that value.
        '   * @default #345F92',
        '   */',
        '  color?: string; // two-way: [(color)]',
        '}',
        '```',
        '',
        '## Outputs',
        '',
        '```',
        'export type ColorPickerComponentOutputs = {',
        '  colorChange: (e: string) => void;',
        '}',
        '```',
      ]);
    });

    it.each(['all', 'inputs'] as const)(
      'documents the same api surface when the props table is `%s`',
      (propsTable) => {
        givenStoryFile();
        const manager = managerReturning(metaFor(colorPicker));
        const apiPayload = buildDocgenPayload(
          { entry },
          context(managerReturning(metaFor(colorPicker)), { propsTable: 'api' })
        );

        const payload = buildDocgenPayload({ entry }, context(manager, { propsTable }));

        expect(payload?.apiDescription).toBe(apiPayload?.apiDescription);
        expect(payload?.apiDescription).toContain('## Outputs');
        expect(payload?.apiDescription).not.toContain('cdr');
      }
    );

    it('is omitted for a component that binds nothing', () => {
      givenStoryFile();
      const manager = managerReturning(
        metaFor(componentEntry({ inputsClass: [], outputsClass: [] }))
      );

      const payload = buildDocgenPayload({ entry }, context(manager));

      expect(payload?.apiDescription).toBeUndefined();
      expect(payload?.renderer).toBe('angular');
    });
  });

  describe('component resolution', () => {
    it('asks the analyzer for the default export and reports its class name', () => {
      givenStoryFile(`
        import Button from './default-button.component';
        export default { title: 'Button', component: Button };
      `);
      const manager = managerReturning(
        metaFor(componentEntry({ name: 'DefaultExportedButtonComponent' }))
      );

      const payload = buildDocgenPayload({ entry }, context(manager));

      expect(manager.extractComponentMeta).toHaveBeenCalledExactlyOnceWith(
        join(FIXTURES, 'default-button.component.ts'),
        { exportName: 'default', localName: 'Button' }
      );
      expect(payload?.name).toBe('DefaultExportedButtonComponent');
    });

    it('analyzes the story file itself for a component declared inside it', () => {
      givenStoryFile(`
        class ButtonComponent {}
        export default { title: 'Button', component: ButtonComponent };
      `);
      const manager = managerReturning(metaFor(componentEntry({ file: STORY_PATH })));

      const payload = buildDocgenPayload({ entry }, context(manager));

      expect(manager.extractComponentMeta).toHaveBeenCalledExactlyOnceWith(STORY_PATH, {
        exportName: 'ButtonComponent',
        localName: 'ButtonComponent',
      });
      expect(payload?.error).toBeUndefined();
    });
  });

  describe('subcomponents', () => {
    const ICON_PATH = join(FIXTURES, 'icon.component.ts');
    const managerByPath = () => ({
      extractComponentMeta: vi.fn<AngularComponentMetaSource['extractComponentMeta']>((path) =>
        path === ICON_PATH
          ? metaFor(componentEntry({ name: 'IconComponent', file: ICON_PATH, inputsClass: [] }))
          : metaFor(componentEntry())
      ),
    });

    it('documents each declared subcomponent in declaration order, also through a barrel', () => {
      givenStoryFile(`
        import { ButtonComponent } from './button.component';
        import { UI } from './ui';
        export default {
          title: 'Button',
          component: ButtonComponent,
          subcomponents: { Icon: UI.IconComponent, Again: ButtonComponent },
        };
      `);
      const manager = managerByPath();

      const payload = buildDocgenPayload({ entry }, context(manager));

      expect(manager.extractComponentMeta).toHaveBeenCalledWith(ICON_PATH, {
        exportName: 'IconComponent',
        localName: 'IconComponent',
      });
      expect(Object.keys(payload?.subcomponents ?? {})).toEqual(['Icon', 'Again']);
      expect(payload?.subcomponents?.Icon).toMatchObject({
        name: 'IconComponent',
        path: `./${relative(process.cwd(), ICON_PATH).replaceAll('\\', '/')}`,
        renderer: 'angular',
        argTypes: {},
      });
      expect(payload?.subcomponents?.Again?.argTypes?.label).toMatchObject({ name: 'label' });
      expect(payload?.subcomponents?.Icon).not.toHaveProperty('angularComponentMeta');
    });

    it('keeps a subcomponent that does not resolve to its own entry', () => {
      givenStoryFile(`
        import { ButtonComponent } from './button.component';
        export default {
          title: 'Button',
          component: ButtonComponent,
          subcomponents: { Global: globalThis.Icon },
        };
      `);

      const payload = buildDocgenPayload({ entry }, context(managerByPath()));

      expect(payload?.error).toBeUndefined();
      expect(payload?.argTypes?.label).toMatchObject({ name: 'label' });
      expect(payload?.subcomponents?.Global).toMatchObject({
        name: 'Global',
        error: { name: 'AngularComponentMetaNotFound' },
      });
      expect(payload?.subcomponents?.Global?.error?.message).toContain(
        '`subcomponents.Global: globalThis.Icon`'
      );
    });
  });

  it('reports a member the barrel does not export, rather than documenting another class', () => {
    givenStoryFile(`
      import { UI } from './ui';
      export default { title: 'Button', component: UI.Nope };
    `);
    const manager = managerReturning(metaFor(componentEntry()));

    const payload = buildDocgenPayload({ entry }, context(manager));

    expect(payload?.error?.name).toBe('AngularComponentMetaNotFound');
    expect(payload?.error?.message).toContain('"./icon.component" has no export "Nope"');
    expect(manager.extractComponentMeta).not.toHaveBeenCalled();
  });

  describe('component reached through another module', () => {
    it('follows a property access on a namespace import to the component it names', () => {
      givenStoryFile(`
        import * as internal from './button.internal';
        export default { title: 'Button', component: internal.config.component };
      `);
      const manager = managerReturning(metaFor(componentEntry()));

      const payload = buildDocgenPayload({ entry }, context(manager));

      expect(manager.extractComponentMeta).toHaveBeenCalledExactlyOnceWith(COMPONENT_PATH, {
        exportName: 'ButtonComponent',
        localName: 'ButtonComponent',
      });
      expect(payload?.error).toBeUndefined();
      expect(payload?.argTypes?.label).toMatchObject({ name: 'label' });
    });

    it('names an unreadable expression by the expression itself, not the story title', () => {
      // The docgen-harness sandbox recorder treats a payload named `globalThis...` as an artifact
      // of the shared template stories rather than a real component, and filters it out on that
      // name alone (`isGloballyReferenced` in sandbox-baselines/read-static-docgen.ts). Naming this
      // payload by the story title instead of the unreadable expression breaks that filter silently.
      givenStoryFile(`
        export default { title: 'Button', component: globalThis.__TEMPLATE_COMPONENTS__.Button };
      `);
      const manager = managerReturning(metaFor(componentEntry()));

      const payload = buildDocgenPayload({ entry }, context(manager));

      expect(payload?.error?.name).toBe('AngularComponentMetaNotFound');
      expect(payload?.name).toBe('globalThis.__TEMPLATE_COMPONENTS__.Button');
    });

    it('does not blame the story file for an unresolved import that lives in the module the chain names', () => {
      givenStoryFile(`
        import * as internal from './button.internal-broken-import';
        export default { title: 'Button', component: internal.config.component };
      `);
      const manager = managerReturning(metaFor(componentEntry()));

      const payload = buildDocgenPayload({ entry }, context(manager));

      expect(payload?.error?.name).toBe('AngularComponentMetaNotFound');
      expect(payload?.error?.message).toContain('./does-not-exist.component');
      expect(payload?.error?.message).toContain(
        ` in ${projectPath(join(FIXTURES, 'button.internal-broken-import.ts'))},`
      );
      expect(payload?.error?.message).not.toContain(FIXTURES);
      // The story file only names `internal.config.component`; the import statement that fails to
      // resolve is written in button.internal-broken-import.ts, not here.
      expect(payload?.error?.message).not.toContain('The story file imports');
      expect(manager.extractComponentMeta).not.toHaveBeenCalled();
    });

    it('does not send the user to the story file to fix a type-only import that lives elsewhere', () => {
      givenStoryFile(`
        import * as internal from './button.internal-type-only';
        export default { title: 'Button', component: internal.config.component };
      `);
      const manager = managerReturning(metaFor(componentEntry()));

      const payload = buildDocgenPayload({ entry }, context(manager));

      expect(payload?.error?.name).toBe('AngularComponentMetaNotFound');
      // The type-only import is in button.internal-type-only.ts; the story file binds nothing here.
      expect(payload?.error?.message).not.toContain(`in ${entry.importPath}`);
      expect(payload?.error?.message).not.toContain(FIXTURES);
      expect(manager.extractComponentMeta).not.toHaveBeenCalled();
    });
  });

  describe('error payloads', () => {
    it('names the file and export, and points at tsconfig coverage, when extraction misses', () => {
      givenStoryFile();
      const manager = managerReturning(undefined);

      const payload = buildDocgenPayload({ entry }, context(manager));

      expect(payload?.error?.name).toBe('AngularComponentMetaNotFound');
      expect(payload?.error?.message).toContain(` of ${projectPath(COMPONENT_PATH)}.`);
      expect(payload?.error?.message).not.toContain(FIXTURES);
      expect(payload?.error?.message).toContain('"ButtonComponent"');
      expect(payload?.error?.message).toContain('tsconfig.json');
      expect(payload).toMatchObject({ id: 'button', name: 'ButtonComponent', jsDocTags: {} });
      expect(payload?.argTypes).toBeUndefined();
      expect(payload?.angularComponentMeta).toBeUndefined();
    });

    it('converts an analyzer throw into an error payload instead of letting it escape', () => {
      givenStoryFile();
      const manager = {
        extractComponentMeta: vi.fn<AngularComponentMetaSource['extractComponentMeta']>(() => {
          throw new TypeError('Debug Failure. False expression.');
        }),
      };

      const payload = buildDocgenPayload({ entry }, context(manager));

      expect(payload?.error?.name).toBe('AngularComponentMetaExtractionFailed');
      expect(payload?.error?.message).toContain('Debug Failure. False expression.');
      expect(payload?.error?.message).toContain(` from ${projectPath(COMPONENT_PATH)}:`);
      expect(payload?.error?.message).not.toContain(FIXTURES);
      expect(payload).toMatchObject({ id: 'button', name: 'ButtonComponent', jsDocTags: {} });
      expect(payload?.argTypes).toBeUndefined();
    });

    it('reports a component expression it cannot follow instead of staying silent', () => {
      givenStoryFile(`
        import * as internal from './nowhere';
        export default { title: 'Button', component: internal.config.component };
      `);
      const manager = managerReturning(metaFor(componentEntry()));

      const payload = buildDocgenPayload({ entry }, context(manager));

      expect(payload?.error?.name).toBe('AngularComponentMetaNotFound');
      expect(payload?.error?.message).toContain('internal.config.component');
      expect(payload?.error?.message).toContain(
        `Assign the component to a name in ${entry.importPath}.`
      );
      expect(payload?.error?.message).not.toContain(FIXTURES);
      expect(payload).toMatchObject({ id: 'button', jsDocTags: {} });
      expect(manager.extractComponentMeta).not.toHaveBeenCalled();
    });

    it('reports a type-only component import instead of staying silent', () => {
      givenStoryFile(`
        import type { ButtonComponent } from './button.component';
        export default { title: 'Button', component: ButtonComponent };
      `);
      const manager = managerReturning(metaFor(componentEntry()));

      const payload = buildDocgenPayload({ entry }, context(manager));

      expect(payload?.error?.name).toBe('AngularComponentMetaNotFound');
      expect(payload?.error?.message).toContain(` from ${entry.importPath} `);
      expect(payload?.error?.message).not.toContain(FIXTURES);
      expect(manager.extractComponentMeta).not.toHaveBeenCalled();
    });

    it('reports an import that resolves to no file without asking the analyzer', () => {
      givenStoryFile(`
        import { ButtonComponent } from './nope.component';
        export default { title: 'Button', component: ButtonComponent };
      `);
      const manager = managerReturning(metaFor(componentEntry()));

      const payload = buildDocgenPayload({ entry }, context(manager));

      expect(payload?.error?.name).toBe('AngularComponentMetaNotFound');
      expect(payload?.error?.message).toContain('./nope.component');
      expect(payload?.error?.message).not.toContain(FIXTURES);
      expect(manager.extractComponentMeta).not.toHaveBeenCalled();
    });
  });

  describe('binding names', () => {
    const forDev: BuildDocgenContext['options'] = { propsTable: 'all', bindingNames: true };
    const aliased = {
      inputsClass: [
        { name: 'label', type: 'string', optional: false },
        { name: 'background-color', field: 'backgroundColor', type: 'string', optional: false },
        { name: 'val', field: 'value', type: 'number', optional: false },
      ],
      outputsClass: [
        { name: 'val', field: 'value', type: 'number' },
        { name: 'closed', field: 'close', type: 'void' },
      ],
    };
    const managerDeclaringIn = (overrides: Record<string, unknown> = aliased) => ({
      extractComponentMeta: vi.fn<AngularComponentMetaSource['extractComponentMeta']>((file) =>
        metaFor(componentEntry({ file, ...overrides }))
      ),
    });

    it('names the field behind each aliased binding, with the module and its export', () => {
      givenStoryFile();

      const payload = buildDocgenPayload({ entry }, context(managerDeclaringIn(), forDev));

      expect(payload?.angularBindingNames).toEqual({
        module: projectPath(COMPONENT_PATH),
        exportName: 'ButtonComponent',
        className: 'ButtonComponent',
        typeParameters: [],
        names: { backgroundColor: 'background-color', value: 'val', close: 'closed' },
      });
    });

    it('names a default export by its class and a generic class by its type parameters', () => {
      givenStoryFile(`
        import Button from './default-button.component';
        export default { title: 'Button', component: Button };
      `);
      const manager = managerDeclaringIn({
        ...aliased,
        name: 'DefaultExportedButtonComponent',
        typeParameters: ['TOption', 'TValue'],
      });

      const payload = buildDocgenPayload({ entry }, context(manager, forDev));

      expect(payload?.angularBindingNames).toMatchObject({
        module: projectPath(join(FIXTURES, 'default-button.component.ts')),
        exportName: 'default',
        className: 'DefaultExportedButtonComponent',
        typeParameters: ['TOption', 'TValue'],
      });
    });

    it('declares a subclass that has no aliased binding, and no other class without one', () => {
      givenStoryFile();
      const unaliased = { inputsClass: [aliased.inputsClass[0]], outputsClass: [] };

      const subclass = buildDocgenPayload(
        { entry },
        context(managerDeclaringIn({ ...unaliased, hasBaseClass: true }), forDev)
      );
      const plain = buildDocgenPayload({ entry }, context(managerDeclaringIn(unaliased), forDev));

      expect(subclass?.angularBindingNames).toMatchObject({ names: {} });
      expect(plain?.argTypes?.label).toBeDefined();
      expect(plain).not.toHaveProperty('angularBindingNames');
    });

    it('leaves a payload as it was when binding names are not asked for', () => {
      givenStoryFile();
      const withoutField = (binding: { field?: string }) => {
        const { field: _, ...rest } = binding;
        return rest;
      };
      const withoutFields = {
        inputsClass: aliased.inputsClass.map(withoutField),
        outputsClass: aliased.outputsClass.map(withoutField),
      };

      const payload = buildDocgenPayload({ entry }, context(managerDeclaringIn()));
      const before = buildDocgenPayload({ entry }, context(managerDeclaringIn(withoutFields)));

      expect(payload?.argTypes?.['background-color']).toBeDefined();
      expect(JSON.stringify(payload)).toBe(JSON.stringify(before));
    });

    it('names no path of this machine', () => {
      givenStoryFile();

      const payload = buildDocgenPayload({ entry }, context(managerDeclaringIn(), forDev));

      expect(payload?.angularBindingNames).toBeDefined();
      expect(JSON.stringify(payload)).not.toContain(homedir());
      expect(JSON.stringify(payload)).not.toContain(process.cwd());
    });

    it('declares nothing for a subcomponent', () => {
      givenStoryFile(`
        import { ButtonComponent } from './button.component';
        import { IconComponent } from './icon.component';
        export default {
          title: 'Button',
          component: ButtonComponent,
          subcomponents: { Icon: IconComponent },
        };
      `);

      const payload = buildDocgenPayload({ entry }, context(managerDeclaringIn(), forDev));

      expect(payload?.angularBindingNames).toBeDefined();
      expect(payload?.subcomponents?.Icon?.argTypes?.['background-color']).toBeDefined();
      expect(payload?.subcomponents?.Icon).not.toHaveProperty('angularBindingNames');
    });

    describe('a class that a declaration cannot reach', () => {
      it('is a class the story file declares', () => {
        givenStoryFile(`
          class ButtonComponent {}
          export default { title: 'Button', component: ButtonComponent };
        `);
        const manager = managerDeclaringIn();

        const payload = buildDocgenPayload({ entry }, context(manager, forDev));

        expect(manager.extractComponentMeta).toHaveBeenCalledWith(STORY_PATH, expect.anything());
        expect(payload?.argTypes?.['background-color']).toBeDefined();
        expect(payload).not.toHaveProperty('angularBindingNames');
      });

      it('is a class its module does not export', () => {
        givenStoryFile(`
          import { config } from './button.private';
          export default { title: 'Button', component: config.component };
        `);
        const manager = managerDeclaringIn();

        const payload = buildDocgenPayload({ entry }, context(manager, forDev));

        expect(manager.extractComponentMeta).toHaveBeenCalledWith(
          join(FIXTURES, 'button.private.ts'),
          { exportName: 'PrivateButtonComponent', localName: 'PrivateButtonComponent' }
        );
        expect(payload?.argTypes?.['background-color']).toBeDefined();
        expect(payload).not.toHaveProperty('angularBindingNames');
      });

      it('is a class the analyzer found in another file than the import resolved to', () => {
        givenStoryFile();
        const manager = managerReturning(
          metaFor(componentEntry({ ...aliased, file: join(FIXTURES, 'icon.component.ts') }))
        );

        const payload = buildDocgenPayload({ entry }, context(manager, forDev));

        expect(payload?.argTypes?.['background-color']).toBeDefined();
        expect(payload).not.toHaveProperty('angularBindingNames');
      });

      it('is a class that node_modules declares', () => {
        givenStoryFile(`
          import { EventEmitter } from '@angular/core';
          export default { title: 'Button', component: EventEmitter };
        `);
        const manager = managerDeclaringIn();

        const payload = buildDocgenPayload({ entry }, context(manager, forDev));

        expect(manager.extractComponentMeta).toHaveBeenCalledWith(
          expect.stringContaining('node_modules'),
          expect.anything()
        );
        expect(payload?.argTypes?.['background-color']).toBeDefined();
        expect(payload).not.toHaveProperty('angularBindingNames');
      });
    });
  });

  describe('"not mine" is not an error', () => {
    it('returns undefined for an entry with no story import path', () => {
      givenStoryFile();
      const docsEntry = {
        id: 'button--docs',
        name: 'Docs',
        title: 'Button',
        type: 'docs',
        importPath: './src/button.mdx',
        storiesImports: [],
        tags: [],
      } as unknown as IndexEntry;
      const manager = managerReturning(metaFor(componentEntry()));

      expect(buildDocgenPayload({ entry: docsEntry }, context(manager))).toBeUndefined();
      expect(manager.extractComponentMeta).not.toHaveBeenCalled();
    });

    it('returns undefined when the story file declares no component, and says why', () => {
      givenStoryFile(`export default { title: 'Button' };`);
      const manager = managerReturning(metaFor(componentEntry()));

      expect(buildDocgenPayload({ entry }, context(manager))).toBeUndefined();
      expect(manager.extractComponentMeta).not.toHaveBeenCalled();
      expect(logger.debug).toHaveBeenCalledWith(
        expect.stringContaining('No Angular component resolved from')
      );
      expect(logger.debug).toHaveBeenCalledWith(expect.stringContaining('button.stories.ts'));
    });
  });
});

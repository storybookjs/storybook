import type { DocgenPayload } from 'storybook/internal/types';

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { dirname, join, relative } from 'pathe';
import ts from 'typescript';

import { AngularComponentMetaManager } from '@storybook/angular-cm';
import { buildDocgenPayload } from '../docgen/build-docgen.ts';
import { latestBindingNames, renderBindingNames } from './render.ts';

vi.mock('node:fs', { spy: true });

const SOURCES = join(dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURES = join(SOURCES, 'client/__testfixtures__/binding-names');
const STORY_PATH = join(FIXTURES, 'button.stories.ts');
const COMPONENTS = './button.component';
const NAMED_CLASSES = [
  'ButtonComponent',
  'TwoWayComponent',
  'PlainComponent',
  'BaseComponent',
  'InheritsComponent',
  'ReAliasesComponent',
  'UnAliasesComponent',
  'SelectComponent',
];

const storyOf = (importClause: string, specifier: string, component: string) => `
  import ${importClause} from '${specifier}';
  export default { component: ${component} };
`;

let rendering: Promise<string> | undefined;
let storySource = '';

beforeEach(async () => {
  const actual = await vi.importActual<typeof import('node:fs')>('node:fs');
  vi.mocked(readFileSync).mockImplementation(((
    path: Parameters<typeof readFileSync>[0],
    ...rest
  ) =>
    path === STORY_PATH ? storySource : actual.readFileSync(path, ...rest)) as typeof readFileSync);
});

const renderFixtureDeclarations = () =>
  (rendering ??= (async () => {
    const typescript = await import('typescript');
    const manager = new AngularComponentMetaManager({
      api: 'compiler',
      typescript: typescript.default ?? typescript,
    });
    const payloadOf = (title: string, source: string) => {
      storySource = source;
      return buildDocgenPayload(
        {
          entry: {
            id: `${title.toLowerCase()}--default`,
            name: 'Default',
            title,
            type: 'story',
            subtype: 'story',
            importPath: relative(process.cwd(), STORY_PATH),
          },
        },
        {
          manager,
          options: { propsTable: 'api', bindingNames: true },
          logger: { warn: vi.fn(), debug: vi.fn() },
          resolvePath: () => STORY_PATH,
        }
      );
    };

    try {
      const payloads = [
        ...NAMED_CLASSES.map((name) => payloadOf(name, storyOf(`{ ${name} }`, COMPONENTS, name))),
        payloadOf('Card', storyOf('Card', './default-export.component', 'Card')),
      ];
      const components = Object.fromEntries(
        payloads.map((payload): [string, DocgenPayload] => {
          if (!payload || payload.error) {
            throw new Error(`No docgen for a fixture class: ${JSON.stringify(payload?.error)}`);
          }
          return [payload.id, payload];
        })
      );
      const declarations = latestBindingNames(new Map(), components);
      return renderBindingNames([...declarations.values()], {
        workingDir: process.cwd(),
        configDir: FIXTURES,
      });
    } finally {
      manager.dispose();
    }
  })());

const declared = (text: string) => text.slice(text.indexOf('\ndeclare module'));

const STORY = join(FIXTURES, 'contract.stories.ts');
const DECLARATIONS = join(FIXTURES, 'contract.generated.d.ts');
const STORY_SOURCE = `import type { StoryObj } from '@storybook/angular-vite';
import type { ButtonComponent } from './button.component';

export const Aliased: StoryObj<ButtonComponent> = {
  args: { 'background-color': '#ff0', val: 2, valChange: (value: number) => {} },
};
export const FieldName: StoryObj<ButtonComponent> = { args: { backgroundColor: '#ff0' } };
export const ChangeOfFieldName: StoryObj<ButtonComponent> = { args: { valueChange: () => {} } };
`;

const compileStory = (declarations: string | undefined) => {
  const virtual = new Map([[STORY, STORY_SOURCE]]);
  if (declarations !== undefined) {
    virtual.set(DECLARATIONS, declarations);
  }

  const config = ts.getParsedCommandLineOfConfigFile(
    join(SOURCES, '../tsconfig.json'),
    {
      noEmit: true,
      skipLibCheck: false,
      paths: { '@storybook/angular-vite': [join(SOURCES, 'index.ts')] },
    },
    { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} }
  );
  if (!config) {
    throw new Error('The package tsconfig did not parse.');
  }
  const host = ts.createCompilerHost(config.options);
  const { fileExists, readFile } = host;
  host.fileExists = (file) => virtual.has(file) || fileExists(file);
  host.readFile = (file) => virtual.get(file) ?? readFile(file);

  const program = ts.createProgram({
    rootNames: [...virtual.keys()],
    options: config.options,
    host,
  });
  return [...virtual.keys()].flatMap((file) => {
    const sourceFile = program.getSourceFile(file);
    if (!sourceFile) {
      throw new Error(`${file} is not in the program.`);
    }
    return [
      ...program.getSyntacticDiagnostics(sourceFile),
      ...program.getSemanticDiagnostics(sourceFile),
    ].map((diagnostic) => {
      const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
      const { line } = sourceFile.getLineAndCharacterOfPosition(diagnostic.start ?? 0);
      return {
        file: relative(FIXTURES, file),
        statement: sourceFile.text.split('\n')[line].trim().split(':')[0],
        code: diagnostic.code,
        suggestion: /Did you mean to write '([^']+)'\?/.exec(message)?.[1],
      };
    });
  });
};

describe('the declarations the dev server writes', () => {
  it('are the ones the type tests check args against', async () => {
    const committed = readFileSync(join(FIXTURES, 'angular-args.generated.d.ts'), 'utf8');

    expect(declared(await renderFixtureDeclarations())).toBe(declared(String(committed)));
  }, 60_000);

  it('give story args the binding names, through the import of the package', async () => {
    expect(compileStory(await renderFixtureDeclarations())).toEqual([
      {
        file: 'contract.stories.ts',
        statement: 'export const FieldName',
        code: 2561,
        suggestion: 'background-color',
      },
      {
        file: 'contract.stories.ts',
        statement: 'export const ChangeOfFieldName',
        code: 2561,
        suggestion: 'valChange',
      },
    ]);
  }, 120_000);

  it('are what makes the binding names args: without them the alias is the error', () => {
    expect(compileStory(undefined)).toEqual([
      {
        file: 'contract.stories.ts',
        statement: 'args',
        code: 2353,
        suggestion: undefined,
      },
    ]);
  }, 120_000);
});

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { SourceEditor } from '../../csf-tools/estree/editor.ts';
import { parseReferenceModule } from '../../csf-tools/story-shape/reference-context.ts';
import { jsTsSourceExtensions } from '../../shared/constants/extensions.ts';
import { asBatch } from './batch.ts';
import {
  type ExportReader,
  createExportIndex,
  exportIndexOf,
  followExport,
} from './follow-export.ts';
import { createModuleResolver } from './module-resolver.ts';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '__testfixtures__');
const BARREL = join(FIXTURES, 'barrel');
const BUTTON = join(FIXTURES, 'button.component.ts');

const plainReader: ExportReader = {
  resolver: createModuleResolver({ extensions: [...jsTsSourceExtensions] }),
};

describe.each([
  ['a reader', plainReader],
  ['an export index', createExportIndex(plainReader)],
])('followExport with %s', (_, reader) => {
  it('follows a re-export to the declaration it comes from', () => {
    expect(followExport(reader, join(BARREL, 'ui', 'index.ts'), 'Button')).toEqual({
      kind: 'declaration',
      filePath: BUTTON,
      exportName: 'ButtonComponent',
      localName: 'ButtonComponent',
    });
  });

  it('reports a namespace export with the module that writes its specifier', () => {
    expect(followExport(reader, join(BARREL, 'index.ts'), 'Forwarded')).toEqual({
      kind: 'namespace',
      importId: './ui',
      importer: join(BARREL, 'forwarded.ts'),
      path: join(BARREL, 'ui', 'index.ts'),
    });
  });

  it('follows a default export that names an import', () => {
    expect(followExport(reader, join(BARREL, 'default-export.ts'), 'default')).toEqual({
      kind: 'declaration',
      filePath: BUTTON,
      exportName: 'ButtonComponent',
      localName: 'ButtonComponent',
    });
  });

  it('reports a name an `export *` cycle leads back to as missing', () => {
    expect(followExport(reader, join(BARREL, 'cycle-a.ts'), 'Button')).toEqual({ kind: 'missing' });
  });

  it('reports a name no module on the way exports as missing', () => {
    expect(followExport(reader, join(BARREL, 'index.ts'), 'Nope')).toEqual({ kind: 'missing' });
  });

  it('follows a default export of a local constant to the constant', () => {
    expect(followExport(reader, join(BARREL, 'default-renamed.ts'), 'Button')).toEqual({
      kind: 'declaration',
      filePath: join(BARREL, 'default-const.ts'),
      exportName: 'default',
      localName: 'Impl',
    });
  });

  it('reads each module through the reader, and stops at an export the reader says a file owns', () => {
    const read: string[] = [];
    const origin = followExport(
      {
        ...reader,
        readModule: (filePath) => {
          read.push(filePath);
          return parseReferenceModule(filePath);
        },
        ownsExport: (filePath, exportName) =>
          filePath === join(BARREL, 'ui', 'index.ts') && exportName === 'Button',
      },
      join(BARREL, 'forwarded.ts'),
      'Forwarded'
    );
    expect(origin).toMatchObject({ kind: 'namespace', path: join(BARREL, 'ui', 'index.ts') });
    expect(read).toEqual([join(BARREL, 'forwarded.ts')]);

    expect(
      followExport(
        { ...reader, ownsExport: (filePath) => filePath === join(BARREL, 'ui', 'index.ts') },
        join(BARREL, 'ui', 'index.ts'),
        'Button'
      )
    ).toEqual({
      kind: 'declaration',
      filePath: join(BARREL, 'ui', 'index.ts'),
      exportName: 'Button',
      localName: 'Button',
    });
  });

  it('finds an export on a variable that an earlier statement declares too', () => {
    const filePath = join(FIXTURES, 'redeclared.js');
    const source = 'var Button = 1; export var Button = 2;';
    const redeclaredReader = {
      ...reader,
      readModule: () => ({ filePath, editor: new SourceEditor(source, filePath) }),
    };

    expect(followExport(redeclaredReader, filePath, 'Button')).toEqual({
      kind: 'declaration',
      filePath,
      exportName: 'Button',
      localName: 'Button',
    });
  });

  it('finds a name a destructuring export declares anywhere in its pattern', () => {
    const filePath = join(FIXTURES, 'kit.ts');
    const source = 'const kit = {}; export const { Button, parts: [, { Link = kit }] } = kit;';
    const kitReader = {
      ...reader,
      readModule: () => ({ filePath, editor: new SourceEditor(source, filePath) }),
    };
    const declaration = (name: string) => ({
      kind: 'declaration',
      filePath,
      exportName: name,
      localName: name,
    });

    expect(followExport(kitReader, filePath, 'Button')).toEqual(declaration('Button'));
    expect(followExport(kitReader, filePath, 'Link')).toEqual(declaration('Link'));
    expect(followExport(kitReader, filePath, 'kit')).toEqual({ kind: 'missing' });
  });
});

describe('createExportIndex', () => {
  // A library in memory: `index.ts` forwards every module in `modules` with `export *`.
  const library = (modules: Record<string, string>) => {
    const sources: Record<string, string> = {
      index: Object.keys(modules)
        .map((name) => `export * from './${name}';`)
        .join('\n'),
      ...modules,
    };
    const file = (name: string) => join(FIXTURES, 'library', `${name}.ts`);
    const read: string[] = [];
    const reader: ExportReader = {
      resolver: {
        resolveFileSync: (fromFile, specifier) => {
          if (specifier === './missing') {
            throw new Error(`Cannot find ${specifier}`);
          }
          return join(dirname(fromFile), `${specifier}.ts`);
        },
        resolveSync: (fromDirectory, specifier) => join(fromDirectory, `${specifier}.ts`),
      },
      readModule: (filePath) => {
        read.push(filePath);
        const name = Object.keys(sources).find((candidate) => file(candidate) === filePath);
        return name === undefined
          ? undefined
          : { filePath, editor: new SourceEditor(sources[name], filePath) };
      },
    };
    return { reader, file, read };
  };
  const declaration = (filePath: string, name: string) => ({
    kind: 'declaration',
    filePath,
    exportName: name,
    localName: name,
  });

  it('reads each module once for all the exports followed through a barrel', () => {
    const { reader, file, read } = library({
      button: 'export const Button = 1;',
      card: 'export function Card() {}',
      input: 'export class Input {}',
    });
    const index = createExportIndex(reader);

    expect(followExport(index, file('index'), 'Input')).toEqual(
      declaration(file('input'), 'Input')
    );
    expect(followExport(index, file('index'), 'Card')).toEqual(declaration(file('card'), 'Card'));
    expect(followExport(index, file('index'), 'Nope')).toEqual({ kind: 'missing' });

    expect(read.toSorted()).toEqual(['button', 'card', 'index', 'input'].map(file));
  });

  // `index.ts` forwards the barrel `parts.ts`, which forwards two components, and then `other.ts`.
  const nested = () => {
    const { reader, file, read } = library({
      parts: "export * from './button';\nexport * from './card';",
      other: 'export const Other = 1;',
    });
    const sources: Record<string, string> = {
      [file('button')]: 'export const Button = 1;',
      [file('card')]: 'export const Card = 1;',
    };
    const index = createExportIndex({
      ...reader,
      readModule: (filePath) =>
        filePath in sources
          ? (read.push(filePath),
            { filePath, editor: new SourceEditor(sources[filePath], filePath) })
          : reader.readModule?.(filePath),
    });
    // The modules that following `name` goes into, whether it reads them or has read them.
    const entered = (name: string) => {
      const modules: string[] = [];
      const readModule = (filePath: string) => {
        modules.push(filePath);
        return index.readModule?.(filePath);
      };
      followExport({ ...index, readModule }, file('index'), name);
      return modules;
    };
    return { index, file, read, entered };
  };

  it('reads only the modules on the way to the first export followed', () => {
    const { index, file, read } = nested();

    followExport(index, file('index'), 'Button');

    expect(read).toEqual([file('index'), file('parts'), file('button')]);
  });

  it('follows a name into a barrel that it read in part', () => {
    const { index, file } = nested();
    followExport(index, file('index'), 'Button');

    expect(followExport(index, file('index'), 'Card')).toEqual(declaration(file('card'), 'Card'));
  });

  it('follows a name past a barrel once it read all that the barrel forwards', () => {
    const { file, entered } = nested();

    // Reads `button.ts`, then finds `card.ts` unread and goes into `parts.ts` to read it.
    entered('Button');
    expect(entered('Other')).toEqual([file('index'), file('parts'), file('card'), file('other')]);

    expect(entered('Other')).toEqual([file('index'), file('other')]);
  });

  it('resolves the modules a barrel forwards once', () => {
    const { reader, file } = library({
      button: 'export const Button = 1;',
      card: 'export const Card = 1;',
    });
    const resolved: string[] = [];
    const index = createExportIndex({
      ...reader,
      resolver: {
        ...reader.resolver,
        resolveFileSync: (fromFile, specifier) => {
          resolved.push(specifier);
          return reader.resolver.resolveFileSync(fromFile, specifier);
        },
      },
    });

    for (const name of ['Card', 'Button', 'Card', 'Nope']) {
      followExport(index, file('index'), name);
    }

    expect(resolved.toSorted()).toEqual(['./button', './card']);
  });

  it.each([
    ['a nested barrel', { parts: "export * from './button';", button: 'export const Button = 1;' }],
    ['a renamed export', { button: 'const Impl = 1; export { Impl as Button };' }],
    ['a destructured export', { button: 'export const { Button } = {};' }],
    ['a default export', { button: 'export default 1;' }],
    ['a namespace export', { parts: "export * as Button from './button';", button: '' }],
    ['a module it cannot read', { parts: "export * from './unreadable';" }],
    ['a specifier that does not resolve', { parts: "export * from './missing';" }],
    [
      'a type-only `export *`',
      { parts: "export type * from './button';", button: 'export const Button = 1;' },
    ],
    ['a type-only export', { button: 'const Impl = 1; export type { Impl as Button };' }],
    ['a string name', { button: "const Impl = 1; export { Impl as 'Button' };" }],
    ['a module with no export syntax', { legacy: 'exports.Button = 1;' }],
    ['a barrel that forwards itself', { parts: "export * from './index';" }],
    [
      'a module after one that may export any name',
      { legacy: '', button: 'export const Button = 1;' },
    ],
  ])('follows an export through %s as a reader without an index does', (_, modules) => {
    const { reader, file } = library(modules);
    const index = createExportIndex(reader);

    // The second time around, the index has read the modules and lists them.
    for (const name of ['Button', 'default', 'Nope', 'Button', 'default', 'Nope']) {
      expect(followExport(index, file('index'), name)).toEqual(
        followExport(reader, file('index'), name)
      );
    }
  });
});

describe('exportIndexOf in a batch', () => {
  const reader = (): ExportReader => ({ ...plainReader });
  const afterATurn = () => new Promise((resolve) => setImmediate(resolve));

  it('gives everything in the batch one index of a reader, and each reader its own', async () => {
    const [buttons, icons] = [reader(), reader()];

    const indexes = await asBatch(async () => {
      const first = exportIndexOf(buttons);
      await afterATurn();
      return [first, ...(await Promise.all([buttons, icons].map(async (r) => exportIndexOf(r))))];
    });

    expect(indexes[1]).toBe(indexes[0]);
    expect(indexes[2]).not.toBe(indexes[0]);
  });

  it('gives each batch its own index, and a batch inside a batch the index of that batch', async () => {
    const buttons = reader();

    const [outer, inner, next] = [
      ...(await asBatch(async () => [
        exportIndexOf(buttons),
        await asBatch(() => exportIndexOf(buttons)),
      ])),
      await asBatch(() => exportIndexOf(buttons)),
    ];

    expect(inner).toBe(outer);
    expect(next).not.toBe(outer);
  });

  it('gives what runs on after the batch an index of its own', async () => {
    const buttons = reader();
    let late: Promise<ExportReader> | undefined;

    const inBatch = await asBatch(() => {
      late = afterATurn().then(() => exportIndexOf(buttons));
      return exportIndexOf(buttons);
    });

    expect(await late).not.toBe(inBatch);
    expect(exportIndexOf(buttons)).not.toBe(exportIndexOf(buttons));
  });

  it('ends the batch when its work fails', async () => {
    const buttons = reader();
    let late: Promise<ExportReader> | undefined;
    let inBatch: ExportReader | undefined;

    await expect(
      asBatch(async () => {
        inBatch = exportIndexOf(buttons);
        late = afterATurn().then(() => exportIndexOf(buttons));
        throw new Error('The story file cannot be read');
      })
    ).rejects.toThrow('The story file cannot be read');

    expect(await late).not.toBe(inBatch);
  });

  it('takes an index as the index it is', async () => {
    const index = createExportIndex(reader());

    expect(await asBatch(() => exportIndexOf(index))).toBe(index);
  });
});

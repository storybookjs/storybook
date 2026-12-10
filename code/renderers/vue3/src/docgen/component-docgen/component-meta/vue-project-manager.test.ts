import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DocgenProgramOptions } from 'storybook/internal/component-meta';
import type { IndexEntry } from 'storybook/internal/types';

import ts from 'typescript';
import { type ComponentMetaChecker, createCheckerByJson } from 'vue-component-meta';
import { createCompilerDocgenTypeScript } from '@storybook/component-meta-typescript';

import { buildDocgenPayload } from '../build-docgen.ts';
import { VueComponentMetaManager, VueComponentMetaProject } from './vue-project-manager.ts';

// Passed through, so that a test can count the checkers a request builds.
vi.mock('vue-component-meta', async (importOriginal) => {
  const original = await importOriginal<typeof import('vue-component-meta')>();
  return { ...original, createCheckerByJson: vi.fn(original.createCheckerByJson) };
});

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), '../__testfixtures__');
const referencesDir = join(fixturesDir, 'references');

// One manager across the suite — checker construction is the expensive part, and sharing it is
// exactly the production shape (one manager per worker lifetime).
const manager = new VueComponentMetaManager(ts);
afterAll(() => manager.dispose());

const entryFor = (importPath: string, title: string) =>
  ({
    type: 'story',
    subtype: 'story',
    id: title.toLowerCase().replace(/\W+/g, '-'),
    name: 'Default',
    title,
    importPath,
  }) as unknown as IndexEntry;

const docgenForFixture = (importPath: string, title: string) =>
  buildDocgenPayload(
    { entry: entryFor(importPath, title) },
    {
      getChecker: (componentPath) => manager.getCheckerForFile(componentPath),
      resolvePath: (path) => join(fixturesDir, path),
      typescript: ts,
    }
  );

describe('VueComponentMetaManager', () => {
  // The stock `create-vue` scaffold: the root tsconfig is nothing but `references`. The previous
  // single-checker path bailed to a whole-project `include: ['**/*']` fallback here (upstream:
  // vuejs/language-tools#3896); the manager walks the reference chain instead and lands on the
  // sub-config whose `include` actually covers the component.
  it('resolves a component through a references-only root tsconfig to its sub-project', () => {
    const componentPath = join(referencesDir, 'src/RefButton.vue').replace(/\\/g, '/');
    const project = manager.getProjectForFile(componentPath);

    expect(project.configFileName).toBe(
      join(referencesDir, 'tsconfig.app.json').replace(/\\/g, '/')
    );
    // Pin the *direct-include* mechanism: the SFC must appear in the parsed fileNames, so matching
    // is by config contents — not by the slower indirect fallback that probes each candidate
    // project's built program.
    expect(project.getCommandLine().fileNames).toContain(componentPath);
  });

  it('extracts docgen end to end through the manager-resolved checker', async () => {
    const entry = entryFor('./src/RefButton.stories.ts', 'Example/RefButton');

    const payload = await buildDocgenPayload(
      { entry },
      {
        getChecker: (componentPath) => manager.getCheckerForFile(componentPath),
        resolvePath: (importPath) => join(referencesDir, importPath),
        typescript: ts,
      }
    );

    expect(payload?.error).toBeUndefined();
    expect(payload?.argTypes?.label).toMatchObject({
      description: 'Text shown inside the button.',
      type: { name: 'string', required: true },
    });
    // The union survives as a real enum — proof the checker compiled the SFC under a scoped
    // config rather than reporting nothing.
    expect(payload?.argTypes?.tone?.type).toEqual({
      name: 'enum',
      value: ['calm', 'loud'],
      required: false,
    });
    expect(payload?.renderer).toBe('vue3');
    expect(payload?.apiDescription).toContain('## Props');
    // And the payload still satisfies the worker transport.
    expect(() => structuredClone(payload)).not.toThrow();
  });

  it('leaves out props, events and slots marked @ignore, like builder docgen did', async () => {
    const payload = await docgenForFixture('./IgnoredMembers.stories.ts', 'Example/IgnoredMembers');

    expect(Object.keys(payload?.argTypes ?? {}).sort()).toEqual(['change', 'default', 'label']);
  });

  it('uses the title-derived name when meta.component is null', async () => {
    const payload = await docgenForFixture('./NullComponent.stories.ts', 'Example/NullComponent');

    expect(payload?.name).toBe('NullComponent');
  });

  it('uses the resolved display name when meta.component is a cast expression', async () => {
    const payload = await docgenForFixture('./CastComponent.stories.ts', 'Example/CastComponent');

    expect(payload?.error).toBeUndefined();
    expect(payload?.name).toBe('Button');
  });

  it('keeps the authored identifier as the name when the import cannot be resolved', async () => {
    const payload = await docgenForFixture(
      './MissingImportComponent.stories.ts',
      'Example/MissingImportComponent'
    );

    expect(payload?.error?.name).toBe('No component import found');
    expect(payload?.name).toBe('MissingButton');
  });

  it('extracts component-level JSDoc tags from an options API SFC', async () => {
    const payload = await docgenForFixture(
      './jsdoc/OptionsButton.stories.ts',
      'Example/OptionsButton'
    );

    expect(payload?.error).toBeUndefined();
    expect({ description: payload?.description, jsDocTags: payload?.jsDocTags })
      .toMatchInlineSnapshot(`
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
        }
      `);
  });

  it('uses component JSDoc tags before story meta tags while keeping story-only tags', async () => {
    const payload = await docgenForFixture(
      './jsdoc/MixedPrecedenceButton.stories.ts',
      'Example/MixedPrecedenceButton'
    );

    expect(payload?.error).toBeUndefined();
    expect({
      description: payload?.description,
      summary: payload?.summary,
      jsDocTags: payload?.jsDocTags,
    }).toMatchInlineSnapshot(`
        {
          "description": "Story-level description.",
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
            "summary": [
              "Story summary.",
            ],
          },
          "summary": "Story summary.",
        }
      `);
  });

  it('extracts component-level JSDoc tags from a plain TS component', async () => {
    const payload = await docgenForFixture('./jsdoc/PlainButton.stories.ts', 'Example/PlainButton');

    expect(payload?.error).toBeUndefined();
    expect({ description: payload?.description, jsDocTags: payload?.jsDocTags })
      .toMatchInlineSnapshot(`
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
        }
      `);
  });

  it('uses story meta tags when component JSDoc has only a description', async () => {
    const payload = await docgenForFixture(
      './jsdoc/DescriptionOnlyButton.stories.ts',
      'Example/DescriptionOnlyButton'
    );

    expect(payload?.error).toBeUndefined();
    expect({
      description: payload?.description,
      jsDocTags: payload?.jsDocTags,
    }).toMatchInlineSnapshot(`
      {
        "description": "Story-level description.",
        "jsDocTags": {
          "deprecated": [
            "Use OptionsButton.",
          ],
        },
      }
    `);
  });

  it('keeps script setup component tags empty and uses the story meta docblock fallback', async () => {
    const payload = await docgenForFixture('./Button.stories.ts', 'Example/Button');

    expect(payload?.error).toBeUndefined();
    expect({ description: payload?.description, jsDocTags: payload?.jsDocTags })
      .toMatchInlineSnapshot(`
        {
          "description": "A button.",
          "jsDocTags": {
            "deprecated": [
              "Use OptionsButton.",
            ],
            "summary": [
              "Clickable",
            ],
          },
        }
      `);
  });

  // `__testfixtures__/tsconfig.json` has no `include`, so it covers everything beneath it — but
  // only if the parse lists `.vue` files in `fileNames`. A plain TS parse never would (that is why
  // the factory re-enumerates with the Vue extensions as `extraFileExtensions`), and the SFC would
  // only match through the indirect built-program fallback.
  it('matches .vue files to a tsconfig via the Vue-aware command-line parse', () => {
    const componentPath = join(fixturesDir, 'Button.vue').replace(/\\/g, '/');
    const project = manager.getProjectForFile(componentPath);

    expect(project.configFileName).toBe(join(fixturesDir, 'tsconfig.json').replace(/\\/g, '/'));
    expect(project.getCommandLine().fileNames).toContain(componentPath);
  });

  it('serves files no tsconfig covers from the inferred project', async () => {
    const { mkdtemp, writeFile } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const dir = await mkdtemp(join(tmpdir(), 'sb-vue-inferred-'));
    await writeFile(
      join(dir, 'Loose.vue'),
      '<script setup lang="ts">defineProps<{ x: number }>();</script><template><i/></template>'
    );

    const project = manager.getProjectForFile(join(dir, 'Loose.vue'));

    expect(project.configFileName).toBeUndefined();
  });

  it('defers and batches created files until the project is next queried', () => {
    const buttonPath = join(fixturesDir, 'Button.vue').replace(/\\/g, '/');
    const refButtonPath = join(referencesDir, 'src/RefButton.vue').replace(/\\/g, '/');
    const excludedPath = join(fixturesDir, 'excluded.vue').replace(/\\/g, '/');
    const checker = {
      updateFile: vi.fn(),
      clearCache: vi.fn(),
    } as unknown as ComponentMetaChecker;
    const refreshedCommandLine = {
      options: {},
      fileNames: [buttonPath, refButtonPath],
      errors: [],
    } satisfies ts.ParsedCommandLine;
    const getCommandLine = vi.fn(() => refreshedCommandLine);
    const project = new VueComponentMetaProject(
      {
        typescript: ts,
        docgenTypeScript: createCompilerDocgenTypeScript(ts),
        createChecker: () => checker,
      },
      { options: {}, fileNames: [], errors: [] },
      join(fixturesDir, 'tsconfig.json'),
      getCommandLine
    );

    project.onFilesChanged([
      { filePath: buttonPath, type: 'created' },
      { filePath: refButtonPath, type: 'created' },
      { filePath: excludedPath, type: 'created' },
    ]);

    expect(getCommandLine).not.toHaveBeenCalled();
    expect(checker.updateFile).not.toHaveBeenCalled();

    expect(project.getCommandLine()).toBe(refreshedCommandLine);
    expect(getCommandLine).toHaveBeenCalledOnce();
    expect(checker.updateFile).toHaveBeenCalledTimes(2);
    expect(checker.updateFile).toHaveBeenCalledWith(buttonPath, expect.any(String));
    expect(checker.updateFile).toHaveBeenCalledWith(refButtonPath, expect.any(String));
    expect(checker.updateFile).not.toHaveBeenCalledWith(excludedPath, expect.any(String));

    project.getCommandLine();
    expect(getCommandLine).toHaveBeenCalledOnce();
    expect(checker.updateFile).toHaveBeenCalledTimes(2);
  });
});

describe('VueComponentMetaManager checks the files a component imports on each request', () => {
  let dir: string;
  let manager: VueComponentMetaManager;
  let tick = 0;
  // Distinct mtimes in the past, as a file read before the program was built has.
  const write = (name: string, content: string) => {
    const path = join(dir, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
    const time = new Date(Date.now() - 1_000_000 + ++tick * 1000);
    utimesSync(path, time, time);
    return path.replace(/\\/g, '/');
  };
  const remove = (name: string) => rmSync(join(dir, name));
  const propNames = (path: string) =>
    manager
      .getCheckerForFile(path)
      .getComponentMeta(path)
      .props.filter((prop) => !prop.global)
      .map((prop) => prop.name)
      .sort();
  const buttonFrom = (specifier: string) =>
    `<script setup lang="ts">\nimport type { Props } from '${specifier}';\ndefineProps<Props>();\n</script>\n<template><button /></template>\n`;
  const edited = 'export interface Props { label: string; size: string }\n';

  beforeEach(() => {
    // `shared` is outside the tsconfig's `include`, so its files are in the program only because the
    // component imports them.
    dir = mkdtempSync(join(tmpdir(), 'vue-component-meta-'));
    mkdirSync(join(dir, 'node_modules'));
    symlinkSync(
      dirname(createRequire(import.meta.url).resolve('vue/package.json')),
      join(dir, 'node_modules', 'vue'),
      'junction'
    );
    write(
      'tsconfig.json',
      JSON.stringify({
        compilerOptions: { strict: true, moduleResolution: 'bundler' },
        include: ['src'],
      })
    );
    write('shared/types.ts', 'export interface Props { label: string }\n');
    manager = new VueComponentMetaManager(ts);
  });

  afterEach(() => {
    manager.dispose();
    rmSync(dir, { recursive: true, force: true });
  });

  it('sees an edit to a type file', () => {
    const button = write('src/Button.vue', buttonFrom('../shared/types'));
    expect(propNames(button)).toEqual(['label']);

    write('shared/types.ts', edited);

    expect(propNames(button)).toEqual(['label', 'size']);
  });

  it('sees a type file deleted, then created again after a docs request', () => {
    const button = write('src/Button.vue', buttonFrom('../shared/types'));
    expect(propNames(button)).toEqual(['label']);

    remove('shared/types.ts');
    expect(propNames(button)).toEqual([]);
    write('shared/types.ts', edited);

    expect(propNames(button)).toEqual(['label', 'size']);
  });

  it('builds one new checker for a type file created after the first docs request', () => {
    const button = write('src/Button.vue', buttonFrom('../shared/props'));
    expect(propNames(button)).toEqual([]);
    vi.mocked(createCheckerByJson).mockClear();

    write('shared/props.ts', edited);

    expect(propNames(button)).toEqual(['label', 'size']);
    expect(createCheckerByJson).toHaveBeenCalledOnce();
  });

  it('sees a type file created in the program after its import failed', () => {
    const button = write('src/Button.vue', buttonFrom('./props'));
    expect(propNames(button)).toEqual([]);

    // The file event makes the new file part of the program, but not the import that failed.
    const props = write('src/props.ts', edited);
    manager.onFilesChanged([{ filePath: props, type: 'created' }]);

    expect(propNames(button)).toEqual(['label', 'size']);
  });

  it('sees a type file created in a linked workspace package after the first docs request', () => {
    write('packages/ui/package.json', JSON.stringify({ name: '@org/ui' }));
    mkdirSync(join(dir, 'node_modules/@org'));
    symlinkSync(join(dir, 'packages/ui'), join(dir, 'node_modules/@org/ui'), 'junction');
    const button = write('src/Button.vue', buttonFrom('@org/ui/props'));
    expect(propNames(button)).toEqual([]);

    write('packages/ui/props.ts', edited);

    expect(propNames(button)).toEqual(['label', 'size']);
  });

  it('sees a type file edited while no import reached it', () => {
    const button = write('src/Button.vue', buttonFrom('../shared/types'));
    expect(propNames(button)).toEqual(['label']);
    write('src/Button.vue', buttonFrom('../shared/other'));
    expect(propNames(button)).toEqual([]);

    write('shared/types.ts', edited);
    write('src/Button.vue', buttonFrom('../shared/types'));

    expect(propNames(button)).toEqual(['label', 'size']);
  });

  it('sees a .vue file that holds the props deleted, then created again', () => {
    const base = (props: string) =>
      `<script lang="ts">\nexport interface Props { ${props} }\n</script>\n<template><i /></template>\n`;
    // A wildcard declaration, as many Vue projects have, answers the import while the file is gone.
    write('src/shims.d.ts', "declare module '*.vue' { export interface Props {} }\n");
    write('shared/Base.vue', base('label: string'));
    const button = write('src/Button.vue', buttonFrom('../shared/Base.vue'));
    expect(propNames(button)).toEqual(['label']);

    remove('shared/Base.vue');
    expect(propNames(button)).toEqual([]);
    write('shared/Base.vue', base('label: string; size: string'));

    expect(propNames(button)).toEqual(['label', 'size']);
  });

  it('sees an edit to a type file of a component that is only in the program on request', () => {
    const card = write('shared/Card.vue', buttonFrom('./types'));
    expect(propNames(card)).toEqual(['label']);

    write('shared/types.ts', edited);

    expect(propNames(card)).toEqual(['label', 'size']);
  });

  it('builds one new checker for a burst of deleted files', () => {
    write('shared/a.ts', 'export interface A { a: string }\n');
    write('shared/b.ts', 'export interface B { b: string }\n');
    write(
      'shared/types.ts',
      "import type { A } from './a';\nimport type { B } from './b';\nexport interface Props extends A, B { label: string }\n"
    );
    const button = write('src/Button.vue', buttonFrom('../shared/types'));
    expect(propNames(button)).toEqual(['a', 'b', 'label']);
    vi.mocked(createCheckerByJson).mockClear();

    remove('shared/a.ts');
    remove('shared/b.ts');

    expect(propNames(button)).toEqual(['label']);
    expect(createCheckerByJson).toHaveBeenCalledOnce();
  });
});

describe('VueComponentMetaManager program rooted on the stories', () => {
  let dir: string;
  let manager: VueComponentMetaManager | undefined;
  let tick = 0;
  // Distinct mtimes in the past, as a file read before the program was built has.
  const write = (name: string, content: string) => {
    const path = join(dir, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
    const time = new Date(Date.now() - 1_000_000 + ++tick * 1000);
    utimesSync(path, time, time);
    manager?.onFilesChanged([{ filePath: path, type: 'changed' }]);
    return path.replace(/\\/g, '/');
  };
  const start = (options?: DocgenProgramOptions) =>
    (manager = new VueComponentMetaManager(ts, options));
  const propNames = (path: string, storyPath?: string) =>
    manager!
      .getCheckerForFile(path, storyPath)
      .getComponentMeta(path)
      .props.filter((prop) => !prop.global)
      .map((prop) => prop.name)
      .sort();
  const buttonFrom = (specifier: string) =>
    `<script setup lang="ts">\nimport type { Props } from '${specifier}';\ndefineProps<Props>();\n</script>\n<template><button /></template>\n`;
  const story = `import Button from './Button.vue';\nexport default { component: Button };\n`;
  const edited = 'export interface Props { label: string; size: string }\n';
  const augment = (props: string) =>
    `export {};\ndeclare module './types' { interface Props { ${props} } }\n`;

  beforeEach(() => {
    // Inside the package, so that `vue` resolves from the component.
    dir = mkdtempSync(join(fixturesDir, '.roots-'));
    write(
      'tsconfig.json',
      JSON.stringify({
        compilerOptions: { strict: true, moduleResolution: 'bundler' },
        include: ['src'],
      })
    );
    write('src/types.ts', 'export interface Props { label: string }\n');
    write('src/Button.stories.ts', story);
  });

  afterEach(() => {
    manager?.dispose();
    manager = undefined;
    rmSync(dir, { recursive: true, force: true });
  });

  it.each([
    [undefined, false],
    ['full' as const, true],
  ])('with programRoots %s, holds a file nothing imports: %s', (programRoots, expected) => {
    const button = write('src/Button.vue', buttonFrom('./types'));
    const server = write('src/server.ts', 'export const x = 1;\n');

    start({ programRoots });

    expect(propNames(button)).toEqual(['label']);
    expect(manager!.getProjectForFile(button).hasSourceFile(server)).toBe(expected);
  });

  it('sees an augmentation that the preview file reaches through a theme module', () => {
    const button = write('src/Button.vue', buttonFrom('./types'));
    write(
      'src/theme/props.ts',
      "export {};\ndeclare module '../types' { interface Props { tone?: string } }\n"
    );
    write('src/theme/index.ts', "import './props';\nexport const theme = {};\n");
    write(
      '.storybook/preview.ts',
      "import { theme } from '../src/theme';\nexport default { theme };\n"
    );
    start({ previewFile: join(dir, '.storybook/preview.ts') });

    expect(propNames(button)).toEqual(['label', 'tone']);
  });

  // The request-time check also compares the files the preview imports with the disk.
  it('sees an augmentation in a file created after the preview failed to import it', () => {
    const button = write('src/Button.vue', buttonFrom('./types'));
    write('.storybook/preview.ts', "import '../src/theme';\nexport default {};\n");
    start({ previewFile: join(dir, '.storybook/preview.ts') });
    expect(propNames(button)).toEqual(['label']);

    const theme = write('src/theme.ts', augment('tone?: string'));
    manager!.onFilesChanged([{ filePath: theme, type: 'created' }]);

    expect(propNames(button)).toEqual(['label', 'tone']);
  });

  it('sees an augmentation that the preview reaches, edited while the preview did not import it', () => {
    const button = write('src/Button.vue', buttonFrom('./types'));
    write('src/theme.ts', augment('tone?: string'));
    const withTheme = "import '../src/theme';\nexport default {};\n";
    write('.storybook/preview.ts', withTheme);
    start({ previewFile: join(dir, '.storybook/preview.ts') });
    expect(propNames(button)).toEqual(['label', 'tone']);

    write('.storybook/preview.ts', 'export default {};\n');
    expect(propNames(button)).toEqual(['label']);
    write('src/theme.ts', augment('size?: string; tone?: string'));
    write('.storybook/preview.ts', withTheme);

    expect(propNames(button)).toEqual(['label', 'size', 'tone']);
  });

  it('sees an augmentation that only a story reaches, edited while the story did not import it', () => {
    const button = write('src/Button.vue', buttonFrom('./types'));
    write('src/theme.ts', augment('tone?: string'));
    const withTheme = `import './theme';\n${story}`;
    const stories = write('src/Button.stories.ts', withTheme);
    start();
    expect(propNames(button, stories)).toEqual(['label', 'tone']);

    write('src/Button.stories.ts', story);
    expect(propNames(button, stories)).toEqual(['label']);
    write('src/theme.ts', augment('size?: string; tone?: string'));
    write('src/Button.stories.ts', withTheme);

    expect(propNames(button, stories)).toEqual(['label', 'size', 'tone']);
  });

  it('keeps the tsconfig setting `extends` from another folder', () => {
    write(
      'config/base.json',
      JSON.stringify({
        compilerOptions: {
          strict: true,
          moduleResolution: 'bundler',
          paths: { '#types': ['../src/types.ts'] },
        },
      })
    );
    write('tsconfig.json', JSON.stringify({ extends: './config/base.json', include: ['src'] }));
    const button = write('src/Button.vue', buttonFrom('#types'));
    start();

    expect(propNames(button)).toEqual(['label']);
  });

  it('does not keep a component in the program once the only story that imported it stops importing it, and still documents it', () => {
    const button = write('src/Button.vue', buttonFrom('./types'));
    start();
    expect(propNames(button)).toEqual(['label']);

    write('src/Button.stories.ts', `export default { title: 'Button' };\n`);

    expect(manager!.getProjectForFile(button).hasSourceFile(button)).toBe(false);
    expect(propNames(button)).toEqual(['label']);
  });

  it.each([
    ['edited', () => write('src/types.ts', edited)],
    [
      'deleted and created again',
      () => {
        const types = join(dir, 'src/types.ts');
        rmSync(types);
        manager!.onFilesChanged([{ filePath: types, type: 'deleted' }]);
        writeFileSync(types, edited);
        manager!.onFilesChanged([{ filePath: types, type: 'created' }]);
      },
    ],
  ])('sees a type file %s while no import reached it', (_how, change) => {
    start();
    const button = write('src/Button.vue', buttonFrom('./types'));
    expect(propNames(button)).toEqual(['label']);

    write('src/Button.vue', buttonFrom('./other'));
    expect(propNames(button)).toEqual([]);
    change();
    write('src/Button.vue', buttonFrom('./types'));

    expect(propNames(button)).toEqual(['label', 'size']);
  });

  it('sees a type file edited while no import reached it, when only a program built for a file event read it', () => {
    start();
    const button = write('src/Button.vue', buttonFrom('./other'));
    expect(propNames(button)).toEqual([]);

    // An event on the story builds a program that reads the type file; no docs request does.
    write('src/Button.vue', buttonFrom('./types'));
    write('src/Button.stories.ts', story);
    write('src/Button.vue', buttonFrom('./other'));
    write('src/types.ts', edited);
    write('src/Button.vue', buttonFrom('./types'));

    expect(propNames(button)).toEqual(['label', 'size']);
  });

  it('sees a type file deleted, then created again after a docs request', () => {
    const types = join(dir, 'src/types.ts');
    const button = write('src/Button.vue', buttonFrom('./types'));
    start();
    expect(propNames(button)).toEqual(['label']);

    rmSync(types);
    manager!.onFilesChanged([{ filePath: types, type: 'deleted' }]);
    propNames(button);
    writeFileSync(types, edited);
    manager!.onFilesChanged([{ filePath: types, type: 'created' }]);
    expect(propNames(button)).toEqual(['label', 'size']);

    write('src/types.ts', 'export interface Props { label: string; size: string; tone: string }\n');
    expect(propNames(button)).toEqual(['label', 'size', 'tone']);
  });

  it('sees edits to type files that rejoin the program through each other', () => {
    start();
    write('src/extra.ts', 'export interface Props { size: string }\n');
    const button = write('src/Button.vue', buttonFrom('./extra'));
    expect(propNames(button)).toEqual(['size']);
    write('src/Button.vue', buttonFrom('./types'));
    expect(propNames(button)).toEqual(['label']);
    write('src/Button.vue', buttonFrom('./other'));
    expect(propNames(button)).toEqual([]);

    // Both files are out of the program; the edit makes `types.ts` import `extra.ts`.
    write('src/extra.ts', 'export interface Props { size: string; tone: string }\n');
    write(
      'src/types.ts',
      "import type { Props as Extra } from './extra';\nexport interface Props extends Extra { label: string }\n"
    );
    write('src/Button.vue', buttonFrom('./types'));

    expect(propNames(button)).toEqual(['label', 'size', 'tone']);
  });
});

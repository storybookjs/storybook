import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { IndexEntry } from 'storybook/internal/types';

import ts from 'typescript';
import type { ComponentMetaChecker } from 'vue-component-meta';

import { buildDocgenPayload } from '../build-docgen.ts';
import { VueComponentMetaManager, VueComponentMetaProject } from './vue-project-manager.ts';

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
      checker,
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

describe('VueComponentMetaManager checker rooted on the stories', () => {
  const options = {
    strict: true,
    module: 'esnext',
    moduleResolution: 'bundler',
    skipLibCheck: true,
  };
  const tsconfig = (compilerOptions: object, rest: object = { include: ['src'] }) =>
    JSON.stringify({ compilerOptions: { ...options, ...compilerOptions }, ...rest });
  const buttonFrom = (specifier: string) =>
    `<script setup lang="ts">\nimport type { Props } from '${specifier}';\ndefineProps<Props>();\n</script>\n<template><button /></template>\n`;
  const props = 'export interface Props { label: string }\n';

  const docgen = async (
    files: Record<string, string>,
    docgenTsconfig?: string,
    previewFile?: string
  ) => {
    // Inside the package, so that `vue` resolves from the component.
    const dir = mkdtempSync(join(fixturesDir, '.roots-'));
    const all = {
      'tsconfig.json': tsconfig({}),
      'src/Button.stories.ts': `import Button from './Button.vue';\nexport default { title: 'Example/Button', component: Button };\nexport const Default = {};\n`,
      'types/props.ts': props,
      ...files,
    };
    for (const [name, content] of Object.entries(all)) {
      mkdirSync(dirname(join(dir, name)), { recursive: true });
      writeFileSync(join(dir, name), content);
    }
    const target = new VueComponentMetaManager(
      ts,
      docgenTsconfig,
      previewFile && join(dir, previewFile)
    );
    try {
      const payload = await buildDocgenPayload(
        { entry: entryFor('./src/Button.stories.ts', 'Example/Button') },
        {
          getChecker: (componentPath) => target.getCheckerForFile(componentPath),
          resolvePath: (importPath) => join(dir, importPath),
          typescript: ts,
        }
      );
      const project = target.getProjectForFile(join(dir, 'src/Button.vue').replace(/\\/g, '/'));
      return {
        argTypes: Object.keys(payload?.argTypes ?? {}).sort(),
        hasServer: project.hasSourceFile(join(dir, 'src/server.ts').replace(/\\/g, '/')),
      };
    } finally {
      target.dispose();
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it.each([
    [undefined, false],
    ['full', true],
  ])('with docgenTsconfig %s, roots on a file nothing imports: %s', async (value, hasServer) => {
    expect(
      await docgen(
        {
          'src/Button.vue': buttonFrom('../types/props'),
          'src/server.ts': 'export const x = 1;\n',
        },
        value
      )
    ).toEqual({ argTypes: ['label'], hasServer });
  });

  it('sees an augmentation that the preview file reaches through a theme module', async () => {
    const files = {
      'src/Button.vue': buttonFrom('../types/props'),
      'src/theme/props.ts':
        "export {};\ndeclare module '../../types/props' { interface Props { tone?: string } }\n",
      'src/theme/index.ts': "import './props';\nexport const theme = {};\n",
      '.storybook/preview.ts': "import { theme } from '../src/theme';\nexport default { theme };\n",
    };

    expect((await docgen(files, undefined, '.storybook/preview.ts')).argTypes).toEqual([
      'label',
      'tone',
    ]);
  });

  it.each([
    [
      '`paths`',
      {
        'tsconfig.json': tsconfig({ paths: { '#types': ['./types/props.ts'] } }),
        'src/Button.vue': buttonFrom('#types'),
      },
    ],
    [
      '`extends` from another folder',
      {
        'config/base.json': tsconfig({ paths: { '#types': ['../types/props.ts'] } }, {}),
        'tsconfig.json': JSON.stringify({ extends: './config/base.json', include: ['src'] }),
        'src/Button.vue': buttonFrom('#types'),
      },
    ],
    [
      'project references',
      {
        'tsconfig.json': JSON.stringify({
          files: [],
          references: [{ path: './tsconfig.app.json' }],
        }),
        'tsconfig.app.json': tsconfig({ paths: { '#types': ['./types/props.ts'] } }),
        'src/Button.vue': buttonFrom('#types'),
      },
    ],
    [
      '`baseUrl`',
      { 'tsconfig.json': tsconfig({ baseUrl: '.' }), 'src/Button.vue': buttonFrom('types/props') },
    ],
    [
      '`types`',
      {
        'tsconfig.json': tsconfig({ types: ['button-globals'] }),
        'node_modules/@types/button-globals/index.d.ts': 'interface Props { label: string }\n',
        'src/Button.vue':
          '<script setup lang="ts">\ndefineProps<Props>();\n</script>\n<template><button /></template>\n',
      },
    ],
    [
      '`jsx`',
      {
        'tsconfig.json': tsconfig({
          jsx: 'preserve',
          allowImportingTsExtensions: true,
          noEmit: true,
        }),
        'src/Button.vue': buttonFrom('./props.tsx'),
        'src/props.tsx': props,
      },
    ],
  ])('keeps the tsconfig setting %s', async (_setting, files) => {
    expect((await docgen(files)).argTypes).toEqual(['label']);
  });
});

describe('VueComponentMetaManager when a file leaves and rejoins the program', () => {
  let dir: string;
  let manager: VueComponentMetaManager;
  let tick = 0;
  // Distinct mtimes, so that the edits register within one second.
  const write = (name: string, content: string) => {
    const path = join(dir, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
    const time = new Date(Date.now() + ++tick * 1000);
    utimesSync(path, time, time);
    manager.onFilesChanged([{ filePath: path, type: 'changed' }]);
    return path.replace(/\\/g, '/');
  };
  const propNames = (path: string) =>
    manager
      .getCheckerForFile(path)
      .getComponentMeta(path)
      .props.filter((prop) => !prop.global)
      .map((prop) => prop.name);
  const buttonFrom = (specifier: string) =>
    `<script setup lang="ts">\nimport type { Props } from '${specifier}';\ndefineProps<Props>();\n</script>\n<template><button /></template>\n`;
  const story = `import Button from './Button.vue';\nexport default { component: Button };\n`;

  beforeEach(() => {
    // Inside the package, so that `vue` resolves from the component.
    dir = mkdtempSync(join(fixturesDir, '.rejoin-'));
    manager = new VueComponentMetaManager(ts);
    write(
      'tsconfig.json',
      JSON.stringify({
        compilerOptions: { strict: true, moduleResolution: 'bundler' },
        include: ['src'],
      })
    );
    write('src/types.ts', 'export interface Props { label: string }\n');
  });

  afterEach(() => {
    manager.dispose();
    rmSync(dir, { recursive: true, force: true });
  });

  it('sees an edit to a type file made while no import reached it', () => {
    const button = write('src/Button.vue', buttonFrom('./types'));
    write('src/Button.stories.ts', story);
    expect(propNames(button)).toEqual(['label']);

    write('src/Button.vue', buttonFrom('./other'));
    expect(propNames(button)).toEqual([]);
    write('src/types.ts', 'export interface Props { label: string; size: string }\n');
    write('src/Button.vue', buttonFrom('./types'));

    expect(propNames(button)).toEqual(['label', 'size']);
  });

  it('sees a type file deleted and created again while no import reached it', () => {
    const button = write('src/Button.vue', buttonFrom('./types'));
    write('src/Button.stories.ts', story);
    expect(propNames(button)).toEqual(['label']);

    write('src/Button.vue', buttonFrom('./other'));
    expect(propNames(button)).toEqual([]);
    const types = join(dir, 'src/types.ts');
    rmSync(types);
    manager.onFilesChanged([{ filePath: types, type: 'deleted' }]);
    writeFileSync(types, 'export interface Props { label: string; size: string }\n');
    manager.onFilesChanged([{ filePath: types, type: 'created' }]);
    write('src/Button.vue', buttonFrom('./types'));

    expect(propNames(button)).toEqual(['label', 'size']);
  });

  it('documents a component once the only story that imported it stops importing it', () => {
    const button = write('src/Button.vue', buttonFrom('./types'));
    write('src/Button.stories.ts', story);
    write('src/Card.vue', buttonFrom('./types'));
    expect(propNames(join(dir, 'src/Card.vue').replace(/\\/g, '/'))).toEqual(['label']);

    write('src/Button.stories.ts', `export default { title: 'Button' };\n`);

    expect(propNames(button)).toEqual(['label']);
  });
});

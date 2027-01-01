import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { slash } from 'storybook/internal/common';
import type { DocgenProgramOptions } from 'storybook/internal/component-meta';
import type { IndexEntry } from 'storybook/internal/types';

import ts from 'typescript';
import type { ComponentMetaChecker } from 'vue-component-meta';
import { createCompilerDocgenTypeScript } from '@storybook/component-meta-typescript';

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

    expect(payload?.name).toBe('MissingButton');
    const storyPath = slash(
      relative(process.cwd(), join(fixturesDir, 'MissingImportComponent.stories.ts'))
    );
    expect(payload?.error).toEqual({
      name: 'No component import found',
      message: [
        'No component file found for the component declared in meta.component. Import it into the story file.',
        `${storyPath}: (3:0)`,
        '> 3 | export default {',
        '    | ^',
      ].join('\n'),
    });
  });

  it('names the story file when its meta cannot be read', async () => {
    const payload = await docgenForFixture('./NumericTag.stories.ts', 'Example/NumericTag');

    expect(payload?.error).toEqual({
      name: 'Story file could not be parsed',
      message: './NumericTag.stories.ts:\nCSF: Expected tag to be string literal',
    });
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
    return slash(path);
  };
  const remove = (name: string) => rmSync(join(dir, name));
  const propNames = (path: string, story?: string) =>
    manager
      .getCheckerForFile(path, story)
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

  it('sees an edit to a type file that only the story imports', () => {
    const globals = (props: string) =>
      `export {};\ndeclare global { interface ButtonProps { ${props} } }\n`;
    write('shared/globals.ts', globals('label: string'));
    const story = write(
      'src/Button.stories.ts',
      "import '../shared/globals';\nexport default {};\n"
    );
    const button = write(
      'src/Button.vue',
      '<script setup lang="ts">\ndefineProps<ButtonProps>();\n</script>\n<template><button /></template>\n'
    );
    expect(propNames(button, story)).toEqual(['label']);

    write('shared/globals.ts', globals('label: string; size: string'));

    expect(propNames(button, story)).toEqual(['label', 'size']);
  });

  it('sees an edit to a component made after it joined the program with others', () => {
    const component = (props: string) =>
      `<script setup lang="ts">\ndefineProps<{ ${props} }>();\n</script>\n<template><button /></template>\n`;
    // No tsconfig includes `shared`, so these join the inferred project.
    const card = write('shared/Card.vue', component('title: string'));
    const button = write('shared/Button.vue', component('label: string'));
    expect(propNames(card)).toEqual(['title']);

    // The components of a batch join together. The program that has them is built only later.
    manager.getProjectForFile(card).ensureFiles([button]);
    write('shared/Button.vue', component('label: string; size: string'));

    expect(propNames(button)).toEqual(['label', 'size']);
  });

  it('sees a type file created, edited, deleted and created again', () => {
    const button = write('src/Button.vue', buttonFrom('../shared/props'));
    expect(propNames(button)).toEqual([]);

    write('shared/props.ts', 'export interface Props { label: string }\n');
    expect(propNames(button)).toEqual(['label']);

    write('shared/props.ts', edited);
    expect(propNames(button)).toEqual(['label', 'size']);

    remove('shared/props.ts');
    expect(propNames(button)).toEqual([]);

    write('shared/props.ts', edited);
    expect(propNames(button)).toEqual(['label', 'size']);
  });

  it('sees a type file created in the program after its import failed', () => {
    const button = write('src/Button.vue', buttonFrom('./props'));
    expect(propNames(button)).toEqual([]);

    // The file event makes the new file part of the program, but not the import that failed.
    const props = write('src/props.ts', edited);
    manager.onFilesChanged([{ filePath: props, type: 'created' }]);

    expect(propNames(button)).toEqual(['label', 'size']);
  });
});

describe('VueComponentMetaManager program rooted on the stories', () => {
  let dir: string;
  let manager: VueComponentMetaManager | undefined;
  const write = (name: string, content: string) => {
    const path = join(dir, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
    return slash(path);
  };
  const start = (options?: DocgenProgramOptions) =>
    (manager = new VueComponentMetaManager(ts, options));
  const propNames = (path: string) =>
    manager!
      .getCheckerForFile(path)
      .getComponentMeta(path)
      .props.filter((prop) => !prop.global)
      .map((prop) => prop.name)
      .sort();
  const buttonFrom = (specifier: string) =>
    `<script setup lang="ts">\nimport type { Props } from '${specifier}';\ndefineProps<Props>();\n</script>\n<template><button /></template>\n`;
  const story = `import Button from './Button.vue';\nexport default { component: Button };\n`;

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

  // The request-time check also compares the files the preview imports with the disk.
  it('sees an augmentation that the preview file reaches through a theme module, and an edit to it', () => {
    const button = write('src/Button.vue', buttonFrom('./types'));
    const augment = (props: string) =>
      `export {};\ndeclare module '../types' { interface Props { ${props} } }\n`;
    write('src/theme/props.ts', augment('tone?: string'));
    write('src/theme/index.ts', "import './props';\nexport const theme = {};\n");
    write(
      '.storybook/preview.ts',
      "import { theme } from '../src/theme';\nexport default { theme };\n"
    );
    start({ previewFile: join(dir, '.storybook/preview.ts') });
    expect(propNames(button)).toEqual(['label', 'tone']);

    const props = write('src/theme/props.ts', augment('size?: string; tone?: string'));
    const later = new Date(Date.now() + 10_000);
    utimesSync(props, later, later);

    expect(propNames(button)).toEqual(['label', 'size', 'tone']);
  });

  it('still documents a component after the only story that imported it stops importing it', () => {
    const button = write('src/Button.vue', buttonFrom('./types'));
    // Keep freshness checks from adding the initial component as a program root.
    const earlier = new Date(Date.now() - 10_000);
    utimesSync(button, earlier, earlier);
    start();
    expect(propNames(button)).toEqual(['label']);

    const stories = write('src/Button.stories.ts', `export default { title: 'Button' };\n`);
    const later = new Date(Date.now() + 10_000);
    utimesSync(stories, later, later);
    manager!.onFilesChanged([{ filePath: stories, type: 'changed' }]);

    expect(manager!.getProjectForFile(button).hasSourceFile(button)).toBe(false);
    expect(propNames(button)).toEqual(['label']);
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
});

import { cp, mkdir, mkdtemp, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, describe, expect, it } from 'vitest';

import { loadTestTypeScript } from '@storybook/component-meta-typescript/testing';

import { AngularComponentMetaManager } from './manager.ts';
import type { AngularComponentMetaResult } from './types.ts';

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), '__testfixtures__', 'manager');
const normalize = (fileName: string) => fileName.replace(/\\/g, '/');
const togglePath = normalize(join(fixturesDir, 'toggle.component.ts'));

// One manager for the whole suite: building programs is expensive, and it matches production.
const manager = new AngularComponentMetaManager(await loadTestTypeScript());

const scratchDirs: string[] = [];
afterAll(async () => {
  // Dispose first so the LanguageService no longer holds the scratch files.
  manager.dispose();
  await Promise.all(scratchDirs.map((dir) => rm(dir, { recursive: true, force: true })));
});

function inputsOf(result: AngularComponentMetaResult | undefined) {
  const entry = result?.entry;
  if (!entry || (entry.type !== 'component' && entry.type !== 'directive')) {
    throw new Error(`Expected a component or directive entry, got ${entry?.type}`);
  }
  return entry.inputsClass;
}

// The explicit mtime bump makes the edit unambiguous to the mtime-keyed snapshot cache even when
// the write lands within the same millisecond as the previous read.
async function editFile(filePath: string, search: string, replacement: string) {
  const text = await readFile(filePath, 'utf8');
  if (!text.includes(search)) {
    throw new Error(`Fixture drift: "${search}" not found in ${filePath}`);
  }
  await writeFile(filePath, text.replace(search, replacement));
  const future = new Date(Date.now() + 5000);
  await utimes(filePath, future, future);
}

// Copies into a scratch dir so edits never touch the committed fixture.
async function makeScratchCopy(prefix: string) {
  const scratch = await mkdtemp(join(tmpdir(), prefix));
  scratchDirs.push(scratch);
  const projectDir = join(scratch, 'app');
  await cp(fixturesDir, projectDir, { recursive: true });
  return normalize(join(projectDir, 'toggle.component.ts'));
}

describe('AngularComponentMetaManager', () => {
  it('resolves a component to its covering tsconfig project', () => {
    const project = manager.getProjectForFile(togglePath);

    expect(project.configFileName).toBe(normalize(join(fixturesDir, 'tsconfig.json')));
    expect(project.getCommandLine().fileNames).toContain(togglePath);
  });

  it('resolves files under a nested tsconfig to their own project', () => {
    const nestedPath = normalize(join(fixturesDir, 'nested', 'nested-badge.component.ts'));
    const nestedProject = manager.getProjectForFile(nestedPath);
    const rootProject = manager.getProjectForFile(togglePath);

    expect(nestedProject.configFileName).toBe(
      normalize(join(fixturesDir, 'nested', 'tsconfig.json'))
    );
    expect(nestedProject).not.toBe(rootProject);
    expect(rootProject.getCommandLine().fileNames).not.toContain(nestedPath);

    const result = manager.extractComponentMeta(nestedPath, { exportName: 'NestedBadgeComponent' });
    expect(result?.entry.name).toBe('NestedBadgeComponent');
  });

  it('extracts decorator inputs, signal inputs, and cross-file inherited inputs', () => {
    const result = manager.extractComponentMeta(togglePath, { exportName: 'ToggleComponent' });

    expect(result?.entry.name).toBe('ToggleComponent');
    expect(result?.entry.file).toBe(togglePath);

    const inputs = inputsOf(result);
    const names = inputs.map((input) => input.name);
    expect(names).toContain('label'); // @Input() on the component itself
    expect(names).toContain('size'); // signal input()
    expect(names).toContain('disabled'); // @Input() inherited from ./base-toggle.ts

    const label = inputs.find((input) => input.name === 'label');
    expect(label?.initializer?.text).toContain('Toggle');
  });

  it('exposes program source files (component and base) for directory watching', () => {
    manager.extractComponentMeta(togglePath, { exportName: 'ToggleComponent' });

    const paths = manager.getProjectForFile(togglePath).getSourceFilePaths();
    expect(paths).toContain(togglePath);
    expect(paths).toContain(normalize(join(fixturesDir, 'base-toggle.ts')));
  });

  it('picks the default-exported class when exportName is "default"', () => {
    const filePath = normalize(join(fixturesDir, 'default-export.component.ts'));
    const result = manager.extractComponentMeta(filePath, { exportName: 'default' });

    expect(result?.entry.name).toBe('DefaultCardComponent');
  });

  it('resolves `export { X as default }` through the module exports', () => {
    const filePath = normalize(join(fixturesDir, 'aliased-default.component.ts'));
    const result = manager.extractComponentMeta(filePath, { exportName: 'default' });

    expect(result?.entry.name).toBe('AliasedCardComponent');
    expect(inputsOf(result).map((input) => input.name)).toContain('note');
  });

  it('resolves a component behind a star barrel to its defining file', () => {
    const barrelPath = normalize(join(fixturesDir, 'barrel-star.ts'));
    const result = manager.extractComponentMeta(barrelPath, { exportName: 'ToggleComponent' });

    expect(result?.entry.name).toBe('ToggleComponent');
    expect(result?.entry.file).toBe(togglePath);
    expect(inputsOf(result).map((input) => input.name)).toContain('label');
  });

  it('resolves an aliased named re-export through a barrel', () => {
    const barrelPath = normalize(join(fixturesDir, 'barrel-named.ts'));
    const result = manager.extractComponentMeta(barrelPath, { exportName: 'PublicToggle' });

    expect(result?.entry.name).toBe('ToggleComponent');
    expect(result?.entry.file).toBe(togglePath);
  });

  it.each(['button.component.d.ts', 'index.d.ts'])(
    'reads a component compiled into a .d.ts, extracting from %s',
    (entryFile) => {
      const result = manager.extractComponentMeta(
        normalize(join(fixturesDir, 'declarations', entryFile)),
        { exportName: 'ButtonComponent' }
      );

      expect(result?.entry).toMatchObject({
        name: 'ButtonComponent',
        type: 'component',
        file: normalize(join(fixturesDir, 'declarations', 'button.component.d.ts')),
        selector: 'my-button, [my-button]',
        standalone: false,
      });
      expect(inputsOf(result).map((input) => input.name)).toEqual(['disabled', 'label']);
    }
  );

  it('still extracts nothing for a plain .d.ts class re-exported by a declaration barrel', () => {
    const barrelPath = normalize(join(fixturesDir, 'declarations', 'index.d.ts'));

    expect(manager.extractComponentMeta(barrelPath, { exportName: 'ButtonTheme' })).toBeUndefined();
  });

  it('falls back to localName when the export name matches no class', () => {
    const renamed = manager.extractComponentMeta(togglePath, {
      exportName: 'PublicToggle',
      localName: 'ToggleComponent',
    });
    expect(renamed?.entry.name).toBe('ToggleComponent');

    expect(manager.extractComponentMeta(togglePath, { exportName: 'Missing' })).toBeUndefined();
  });

  it('serves files no tsconfig covers from the inferred project', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'sb-acm-inferred-'));
    scratchDirs.push(dir);
    const loosePath = normalize(join(dir, 'loose.component.ts'));
    await writeFile(
      loosePath,
      [
        "import { Component, Input } from '@angular/core';",
        '',
        "@Component({ selector: 'sb-loose', template: '<i></i>' })",
        'export class LooseComponent {',
        '  @Input() amount = 0;',
        '}',
        '',
      ].join('\n')
    );

    const project = manager.getProjectForFile(loosePath);
    expect(project.configFileName).toBeUndefined();

    const result = manager.extractComponentMeta(loosePath, { exportName: 'LooseComponent' });
    expect(inputsOf(result).map((input) => input.name)).toContain('amount');
  });

  it('re-extracts an edited component after onFilesChanged', async () => {
    const componentPath = await makeScratchCopy('sb-acm-watch-');

    const before = manager.extractComponentMeta(componentPath, { exportName: 'ToggleComponent' });
    expect(inputsOf(before).map((input) => input.name)).toContain('label');

    await editFile(componentPath, '@Input() label', '@Input() headline');
    manager.onFilesChanged([{ filePath: componentPath, type: 'changed' }]);

    const after = manager.extractComponentMeta(componentPath, { exportName: 'ToggleComponent' });
    const names = inputsOf(after).map((input) => input.name);
    expect(names).toContain('headline');
    expect(names).not.toContain('label');
  });

  it('re-extracts a rewrite whose mtime is unchanged after onFilesChanged', async () => {
    const componentPath = await makeScratchCopy('sb-acm-mtime-');

    // The mtime is pinned to a whole second so both writes land on the identical timestamp,
    // reproducing a second write within one mtime tick on a coarse-mtime filesystem.
    const pinned = new Date(Math.floor(Date.now() / 1000) * 1000);
    await utimes(componentPath, pinned, pinned);

    const before = manager.extractComponentMeta(componentPath, { exportName: 'ToggleComponent' });
    expect(inputsOf(before).map((input) => input.name)).toContain('label');

    const text = await readFile(componentPath, 'utf8');
    await writeFile(componentPath, text.replace('@Input() label', '@Input() headline'));
    await utimes(componentPath, pinned, pinned);
    expect((await stat(componentPath)).mtime.valueOf()).toBe(pinned.valueOf());

    manager.onFilesChanged([{ filePath: componentPath, type: 'changed' }]);

    const after = manager.extractComponentMeta(componentPath, { exportName: 'ToggleComponent' });
    const names = inputsOf(after).map((input) => input.name);
    expect(names).toContain('headline');
    expect(names).not.toContain('label');
  });

  it('re-extracts inherited members after a base-class edit', async () => {
    const componentPath = await makeScratchCopy('sb-acm-base-');
    const basePath = normalize(join(dirname(componentPath), 'base-toggle.ts'));

    const before = manager.extractComponentMeta(componentPath, { exportName: 'ToggleComponent' });
    expect(inputsOf(before).map((input) => input.name)).toContain('disabled');

    await editFile(basePath, '@Input() disabled', '@Input() muted');
    manager.onFilesChanged([{ filePath: basePath, type: 'changed' }]);

    const after = manager.extractComponentMeta(componentPath, { exportName: 'ToggleComponent' });
    const names = inputsOf(after).map((input) => input.name);
    expect(names).toContain('muted');
    expect(names).not.toContain('disabled');
  });

  it("picks up a created file through the root-set reparse with 'full'", async () => {
    const full = new AngularComponentMetaManager(await loadTestTypeScript(), {
      programRoots: 'full',
    });
    const componentPath = await makeScratchCopy('sb-acm-created-');
    // Build the project first so the created file is genuinely new to its program.
    full.extractComponentMeta(componentPath, { exportName: 'ToggleComponent' });

    const project = full.getProjectForFile(componentPath);
    const extraPath = normalize(join(dirname(componentPath), 'extra.component.ts'));
    expect(project.getSourceFilePaths()).not.toContain(extraPath);

    await writeFile(
      extraPath,
      [
        "import { Component, Input } from '@angular/core';",
        '',
        "@Component({ selector: 'sb-extra', template: '' })",
        'export class ExtraComponent {',
        "  @Input() extra = 'yes';",
        '}',
        '',
      ].join('\n')
    );
    full.onFilesChanged([{ filePath: extraPath, type: 'created' }]);

    expect(project.getSourceFilePaths()).toContain(extraPath);
    const result = full.extractComponentMeta(extraPath, { exportName: 'ExtraComponent' });
    expect(inputsOf(result).map((input) => input.name)).toContain('extra');
    full.dispose();
  });

  it('picks up an edit made before the file was first extracted, without a change event', async () => {
    const componentPath = await makeScratchCopy('sb-acm-first-read-');
    manager.extractComponentMeta(componentPath, { exportName: 'ToggleComponent' });
    const defaultPath = normalize(join(dirname(componentPath), 'default-export.component.ts'));

    await editFile(defaultPath, "heading = ''", "heading = 'Edited'");

    const result = manager.extractComponentMeta(defaultPath, { exportName: 'default' });
    expect(inputsOf(result).find((input) => input.name === 'heading')?.initializer?.text).toContain(
      'Edited'
    );
  });

  it('resolves an import whose file is created after the first extraction, without a change event', async () => {
    const componentPath = await makeScratchCopy('sb-acm-late-import-');
    const dir = dirname(componentPath);
    await writeFile(
      join(dir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: { experimentalDecorators: true, moduleResolution: 'bundler', types: [] },
        files: ['host.component.ts'],
      })
    );
    const hostPath = normalize(join(dir, 'host.component.ts'));
    await writeFile(
      hostPath,
      [
        "import { Component, Input } from '@angular/core';",
        "import { LATER } from './later';",
        '',
        "@Component({ selector: 'sb-host', template: '' })",
        'export class HostComponent {',
        '  @Input() value = LATER;',
        '}',
        '',
      ].join('\n')
    );
    const typeOfValue = () =>
      inputsOf(manager.extractComponentMeta(hostPath, { exportName: 'HostComponent' })).find(
        (input) => input.name === 'value'
      )?.type;
    expect(typeOfValue()).toBe('any');

    const laterPath = normalize(join(dir, 'later.ts'));
    await writeFile(laterPath, "export const LATER: string = 'later';\n");

    expect(typeOfValue()).toBe('string');
  });

  it('sees an edit to a type file that only the story imports, without a change event', async () => {
    const componentPath = await makeScratchCopy('sb-acm-story-import-');
    const dir = dirname(componentPath);
    await writeFile(
      join(dir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: { experimentalDecorators: true, moduleResolution: 'bundler', types: [] },
        files: ['host.component.ts', 'host.stories.ts'],
      })
    );
    const globals = (type: string) => `export {};\ndeclare global { const TONE: ${type}; }\n`;
    const globalsPath = normalize(join(dir, 'globals.ts'));
    await writeFile(globalsPath, globals('string'));
    const storyPath = normalize(join(dir, 'host.stories.ts'));
    await writeFile(storyPath, "import './globals';\nexport default {};\n");
    const hostPath = normalize(join(dir, 'host.component.ts'));
    await writeFile(
      hostPath,
      [
        "import { Component, Input } from '@angular/core';",
        '',
        "@Component({ selector: 'sb-host', template: '' })",
        'export class HostComponent {',
        '  @Input() value = TONE;',
        '}',
        '',
      ].join('\n')
    );
    const typeOfValue = () =>
      inputsOf(
        manager.extractComponentMeta(hostPath, { exportName: 'HostComponent' }, storyPath)
      ).find((input) => input.name === 'value')?.type;
    expect(typeOfValue()).toBe('string');

    await writeFile(globalsPath, globals('number'));

    expect(typeOfValue()).toBe('number');
  });

  it('sees a base class outside the tsconfig deleted, then created again, without change events', async () => {
    const componentPath = await makeScratchCopy('sb-acm-recreated-');
    const sharedPath = normalize(join(dirname(componentPath), '..', 'shared', 'base.ts'));
    await mkdir(dirname(sharedPath));
    const base = await readFile(join(dirname(componentPath), 'base-toggle.ts'), 'utf8');
    await writeFile(sharedPath, base);
    await editFile(componentPath, "'./base-toggle.ts'", "'../shared/base.ts'");
    const inputNames = () =>
      inputsOf(manager.extractComponentMeta(componentPath, { exportName: 'ToggleComponent' })).map(
        (input) => input.name
      );
    expect(inputNames()).toContain('disabled');

    await rm(sharedPath);
    expect(inputNames()).not.toContain('disabled');
    await writeFile(sharedPath, base.replace('@Input() disabled', '@Input() muted'));

    expect(inputNames()).toContain('muted');
  });

  it('sees a base class edit that the project of another tsconfig read first, without change events', async () => {
    const scratch = await mkdtemp(join(tmpdir(), 'sb-acm-two-projects-'));
    scratchDirs.push(scratch);
    const tsconfig = await readFile(join(fixturesDir, 'tsconfig.json'), 'utf8');
    const base = await readFile(join(fixturesDir, 'base-toggle.ts'), 'utf8');
    const toggle = (await readFile(togglePath, 'utf8')).replace(
      "'./base-toggle.ts'",
      "'../shared/base.ts'"
    );
    await mkdir(join(scratch, 'shared'));
    await writeFile(join(scratch, 'shared', 'base.ts'), base);
    const components = [];
    for (const name of ['a', 'b']) {
      await mkdir(join(scratch, name));
      await writeFile(join(scratch, name, 'tsconfig.json'), tsconfig);
      await writeFile(join(scratch, name, 'toggle.component.ts'), toggle);
      components.push(normalize(join(scratch, name, 'toggle.component.ts')));
    }
    const inputNames = (componentPath: string) =>
      inputsOf(manager.extractComponentMeta(componentPath, { exportName: 'ToggleComponent' })).map(
        (input) => input.name
      );
    for (const componentPath of components) {
      expect(inputNames(componentPath)).toContain('disabled');
    }

    await editFile(join(scratch, 'shared', 'base.ts'), '@Input() disabled', '@Input() muted');

    for (const componentPath of components) {
      expect(inputNames(componentPath)).toContain('muted');
    }
  });

  it('picks up an on-disk change through ensureFresh without a change event', async () => {
    const componentPath = await makeScratchCopy('sb-acm-fresh-');

    const before = manager.extractComponentMeta(componentPath, { exportName: 'ToggleComponent' });
    expect(inputsOf(before).find((input) => input.name === 'label')?.initializer?.text).toContain(
      'Toggle'
    );

    await editFile(componentPath, "label = 'Toggle'", "label = 'Switched'");

    const after = manager.extractComponentMeta(componentPath, { exportName: 'ToggleComponent' });
    expect(inputsOf(after).find((input) => input.name === 'label')?.initializer?.text).toContain(
      'Switched'
    );
  });

  it('picks up a base-class edit through the freshness sweep without a change event', async () => {
    const componentPath = await makeScratchCopy('sb-acm-fresh-base-');
    const basePath = normalize(join(dirname(componentPath), 'base-toggle.ts'));

    const before = manager.extractComponentMeta(componentPath, { exportName: 'ToggleComponent' });
    expect(inputsOf(before).map((input) => input.name)).toContain('disabled');

    await editFile(basePath, '@Input() disabled', '@Input() muted');

    const after = manager.extractComponentMeta(componentPath, { exportName: 'ToggleComponent' });
    const names = inputsOf(after).map((input) => input.name);
    expect(names).toContain('muted');
    expect(names).not.toContain('disabled');
  });
});

describe('AngularComponentMetaManager program', () => {
  it.each([
    [undefined, false],
    ['full' as const, true],
  ])(
    'with programRoots %s, holds a component no story imports: %s',
    async (programRoots, expected) => {
      const target = new AngularComponentMetaManager(await loadTestTypeScript(), {
        programRoots,
      });
      try {
        target.extractComponentMeta(togglePath, { exportName: 'ToggleComponent' });
        const unrelated = normalize(join(fixturesDir, 'default-export.component.ts'));

        expect(target.getProjectForFile(togglePath).hasSourceFile(unrelated)).toBe(expected);
      } finally {
        target.dispose();
      }
    }
  );
});

describe('AngularComponentMetaManager and the preview file', () => {
  const toneReturning = (type: string) =>
    `export {};\ndeclare global { function defaultTone(): ${type}; }\n`;
  const withTheme = "import '../theme';\nexport default {};\n";

  const hostStory =
    "import { HostComponent } from './host.component';\nexport default { component: HostComponent };\n";

  const setup = async (preview: string, theme?: string, story = hostStory) => {
    const dir = dirname(await makeScratchCopy('sb-acm-preview-'));
    const hostPath = normalize(join(dir, 'host.component.ts'));
    await writeFile(
      hostPath,
      "import { Component, Input } from '@angular/core';\n@Component({ selector: 'sb-host', template: '' })\nexport class HostComponent {\n  @Input() tone = defaultTone();\n}\n"
    );
    const storyPath = join(dir, 'host.stories.ts');
    await writeFile(storyPath, story);
    if (theme) {
      await writeFile(join(dir, 'theme.ts'), theme);
    }
    await mkdir(join(dir, '.storybook'));
    const previewFile = join(dir, '.storybook', 'preview.ts');
    await writeFile(previewFile, preview);
    const auto = new AngularComponentMetaManager(await loadTestTypeScript(), { previewFile });
    managers.push(auto);
    const toneType = () =>
      inputsOf(
        auto.extractComponentMeta(hostPath, { exportName: 'HostComponent' }, storyPath)
      ).find((input) => input.name === 'tone')?.type;
    // Each write moves the mtime, so that an edit within the same millisecond registers.
    const write = async (filePath: string, text: string, type: 'created' | 'changed') => {
      await writeFile(filePath, text);
      const future = new Date(Date.now() + 5000 * ++writes);
      await utimes(filePath, future, future);
      auto.onFilesChanged([{ filePath: normalize(filePath), type }]);
    };
    return {
      toneType,
      write,
      theme: join(dir, 'theme.ts'),
      preview: previewFile,
      story: storyPath,
    };
  };
  const managers: AngularComponentMetaManager[] = [];
  let writes = 0;
  afterAll(() => managers.forEach((manager) => manager.dispose()));

  it('sees a global type that only the preview file reaches', async () => {
    const { toneType } = await setup(withTheme, toneReturning('Date'));

    expect(toneType()).toBe('Date');
  });

  it('sees a global type that the preview reaches, edited while the preview did not import it', async () => {
    const { toneType, write, theme, preview } = await setup(withTheme, toneReturning('Date'));
    expect(toneType()).toBe('Date');

    await write(preview, 'export default {};\n', 'changed');
    expect(toneType()).not.toBe('Date');
    await write(theme, toneReturning('RegExp'), 'changed');
    await write(preview, withTheme, 'changed');

    expect(toneType()).toBe('RegExp');
  });
});

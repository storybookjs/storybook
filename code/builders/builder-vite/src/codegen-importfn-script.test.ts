import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ImportModule, StoryIndex } from 'storybook/internal/types';

import { generateImportFnScriptCode } from './codegen-importfn-script.ts';
import { importGeneratedCode } from './test-utils.ts';

describe('generateImportFnScriptCode', () => {
  it('should correctly map story paths to import functions for POSIX paths', async () => {
    vi.spyOn(process, 'cwd').mockReturnValue('/absolute/path');

    const index: StoryIndex = {
      v: 5,
      entries: {
        'path-to-story': {
          id: 'path-to-story',
          title: 'Path to Story',
          name: 'Default',
          importPath: './to/abs-story.js',
          type: 'story',
          subtype: 'story',
        },
        'virtual-story': {
          id: 'virtual-story',
          title: 'Virtual Story',
          name: 'Default',
          importPath: 'virtual:story.js',
          type: 'story',
          subtype: 'story',
        },
      },
    };

    const result = generateImportFnScriptCode(index);

    expect(result).toMatchInlineSnapshot(`
      "const importers = {
        "./to/abs-story.js": () => import("/absolute/path/to/abs-story.js"),
        "virtual:story.js": () => import("virtual:story.js")
      };

      export async function importFn(path) {
        return await importers[path]();
      }"
    `);
  });

  it('should correctly map story paths to import functions for Windows paths', async () => {
    vi.spyOn(process, 'cwd').mockReturnValue('C:\\absolute\\path');

    const index: StoryIndex = {
      v: 5,
      entries: {
        'abs-path-to-story': {
          id: 'abs-path-to-story',
          title: 'Absolute Path to Story',
          name: 'Default',
          importPath: 'to\\abs-story.js',
          type: 'story',
          subtype: 'story',
        },
        'virtual-story': {
          id: 'virtual-story',
          title: 'Virtual Story',
          name: 'Default',
          importPath: 'virtual:story.js',
          type: 'story',
          subtype: 'story',
        },
      },
    };

    const result = generateImportFnScriptCode(index);

    expect(result).toMatchInlineSnapshot(`
      "const importers = {
        "./to/abs-story.js": () => import("C:/absolute/path/to/abs-story.js"),
        "virtual:story.js": () => import("virtual:story.js")
      };

      export async function importFn(path) {
        return await importers[path]();
      }"
    `);
  });

  it('should handle an empty index', async () => {
    const result = generateImportFnScriptCode({ v: 5, entries: {} });

    expect(result).toMatchInlineSnapshot(`
      "const importers = {};

      export async function importFn(path) {
        return await importers[path]();
      }"
    `);
  });
});

describe('generateImportFnScriptCode with a module importer', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const index: StoryIndex = {
    v: 5,
    entries: {
      'button--primary': {
        id: 'button--primary',
        title: 'Button',
        name: 'Primary',
        importPath: './Button.stories.js',
        type: 'story',
        subtype: 'story',
      },
    },
  };

  it('imports every file through the importModule function of the importer', async () => {
    vi.spyOn(process, 'cwd').mockReturnValue('/absolute/path');

    expect(generateImportFnScriptCode(index, '/absolute/importer.js')).toMatchInlineSnapshot(`
      "import * as moduleImporter from "/absolute/importer.js";

      function importModule(importPath, importFn) {
        if (typeof moduleImporter.importModule !== 'function') {
          throw new Error("The module importer /absolute/importer.js does not export an importModule function");
        }
        return moduleImporter.importModule(importPath, importFn);
      }

      const importers = {
        "./Button.stories.js": () => import("/absolute/path/Button.stories.js")
      };

      async function importFromBuild(path) {
        if (!Object.hasOwn(importers, path)) {
          throw new Error(\`The Storybook build has no file \${path}\`);
        }
        return importers[path]();
      }

      export async function importFn(path) {
        return await importModule(path, importFromBuild);
      }"
    `);
  });

  it('importFn returns what importModule returns, asked with the path of the index', async () => {
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue('/virtual/returns-module');
    const paths: string[] = [];
    vi.doMock('/virtual/returns-module/Button.stories.js', () => ({ Primary: {} }));
    vi.doMock('/virtual/returns-module/importer.js', () => ({
      importModule: (async (importPath, importFn) => {
        paths.push(importPath);
        return { ...(await importFn(importPath)), loaded: true };
      }) satisfies ImportModule,
    }));

    const code = generateImportFnScriptCode(index, '/virtual/returns-module/importer.js');
    cwd.mockRestore();

    const { importFn } = await importGeneratedCode(code);

    expect(await importFn('./Button.stories.js')).toEqual({
      Primary: {},
      loaded: true,
    });
    expect(paths).toEqual(['./Button.stories.js']);
  });

  it('importModule can return a module for a path the build never saw', async () => {
    vi.doMock('/virtual/runtime-file/importer.js', () => ({
      importModule: ((importPath, importFn) =>
        importPath.endsWith('.stories.json')
          ? { default: { title: 'Runtime' }, Story: {} }
          : importFn(importPath)) satisfies ImportModule,
    }));

    const { importFn } = await importGeneratedCode(
      generateImportFnScriptCode({ v: 5, entries: {} }, '/virtual/runtime-file/importer.js')
    );

    expect(await importFn('./archives/Login.stories.json')).toEqual({
      default: { title: 'Runtime' },
      Story: {},
    });
  });

  it('rejects in importFn with a clear error for a path the build has not', async () => {
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue('/virtual/unknown-path');
    vi.doMock('/virtual/unknown-path/Button.stories.js', () => ({ Primary: {} }));
    vi.doMock('/virtual/unknown-path/importer.js', () => ({
      importModule: ((importPath, importFn) =>
        importFn(importPath).catch((error) => ({ error: error.message }))) satisfies ImportModule,
    }));

    const code = generateImportFnScriptCode(index, '/virtual/unknown-path/importer.js');
    cwd.mockRestore();

    const { importFn } = await importGeneratedCode(code);

    expect(await importFn('./Login.stories.json')).toEqual({
      error: 'The Storybook build has no file ./Login.stories.json',
    });
  });

  it('rejects the import with a clear error when the importer has no importModule export', async () => {
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue('/virtual/missing-export');
    vi.doMock('/virtual/missing-export/Button.stories.js', () => ({ Primary: {} }));
    // A real module reads a missing export as undefined, while a mock throws on an export its
    // factory doesn't define
    vi.doMock('/virtual/missing-export/importer.js', () => ({
      load() {},
      importModule: undefined,
    }));

    const code = generateImportFnScriptCode(index, '/virtual/missing-export/importer.js');
    cwd.mockRestore();

    const { importFn } = await importGeneratedCode(code);

    await expect(importFn('./Button.stories.js')).rejects.toThrow(
      'The module importer /virtual/missing-export/importer.js does not export an importModule function'
    );
  });
});

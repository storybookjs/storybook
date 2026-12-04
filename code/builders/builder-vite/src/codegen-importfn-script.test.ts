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

describe('generateImportFnScriptCode with module importers', () => {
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

    expect(generateImportFnScriptCode(index, ['/absolute/importer.js'])).toMatchInlineSnapshot(`
      "import * as moduleImporter_0 from "/absolute/importer.js";

      function importModuleOf(moduleImporter, specifier) {
        if (typeof moduleImporter.importModule !== 'function') {
          throw new Error(\`The module importer \${specifier} does not export an importModule function\`);
        }
        return moduleImporter.importModule;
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
        return await importModuleOf(moduleImporter_0, "/absolute/importer.js")(path, importFromBuild);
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

    const code = generateImportFnScriptCode(index, ['/virtual/returns-module/importer.js']);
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
      generateImportFnScriptCode({ v: 5, entries: {} }, ['/virtual/runtime-file/importer.js'])
    );

    expect(await importFn('./archives/Login.stories.json')).toEqual({
      default: { title: 'Runtime' },
      Story: {},
    });
  });

  it('asks the last importer first, and each importer passes on to the one before it', async () => {
    vi.spyOn(process, 'cwd').mockReturnValue('/absolute/path');

    expect(generateImportFnScriptCode(index, ['/framework/importer.js', '/project/importer.js']))
      .toMatchInlineSnapshot(`
        "import * as moduleImporter_0 from "/framework/importer.js";
        import * as moduleImporter_1 from "/project/importer.js";

        function importModuleOf(moduleImporter, specifier) {
          if (typeof moduleImporter.importModule !== 'function') {
            throw new Error(\`The module importer \${specifier} does not export an importModule function\`);
          }
          return moduleImporter.importModule;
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
          return await importModuleOf(moduleImporter_1, "/project/importer.js")(path, async (path) => importModuleOf(moduleImporter_0, "/framework/importer.js")(path, importFromBuild));
        }"
      `);
  });

  it('runs the chain from the last importer down to the build', async () => {
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue('/virtual/chain');
    const calls: string[] = [];
    const importer =
      (name: string): ImportModule =>
      async (importPath, importFn) => {
        calls.push(`${name} ${importPath}`);
        return { ...(await importFn(importPath)), [name]: true };
      };
    vi.doMock('/virtual/chain/Button.stories.js', () => ({ Primary: {} }));
    vi.doMock('/virtual/chain/framework.js', () => ({ importModule: importer('framework') }));
    vi.doMock('/virtual/chain/project.js', () => ({ importModule: importer('project') }));

    const code = generateImportFnScriptCode(index, [
      '/virtual/chain/framework.js',
      '/virtual/chain/project.js',
    ]);
    cwd.mockRestore();

    const { importFn } = await importGeneratedCode(code);

    expect(await importFn('./Button.stories.js')).toEqual({
      Primary: {},
      framework: true,
      project: true,
    });
    expect(calls).toEqual(['project ./Button.stories.js', 'framework ./Button.stories.js']);
  });

  it('gives each importer a promise, and a clear rejection for a path the build has not', async () => {
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue('/virtual/plain-object');
    vi.doMock('/virtual/plain-object/Button.stories.js', () => ({ Primary: {} }));
    vi.doMock('/virtual/plain-object/framework.js', () => ({
      // Returns a plain object, not a promise
      importModule: ((importPath, importFn) =>
        importPath.endsWith('.json')
          ? importFn(importPath)
          : { framework: true }) satisfies ImportModule,
    }));
    vi.doMock('/virtual/plain-object/project.js', () => ({
      importModule: ((importPath, importFn) =>
        importFn(importPath)
          .then((module) => ({ ...module, project: true }))
          .catch((error) => ({ error: error.message }))) satisfies ImportModule,
    }));

    const code = generateImportFnScriptCode(index, [
      '/virtual/plain-object/framework.js',
      '/virtual/plain-object/project.js',
    ]);
    cwd.mockRestore();

    const { importFn } = await importGeneratedCode(code);

    expect(await importFn('./Button.stories.js')).toEqual({ framework: true, project: true });
    expect(await importFn('./Login.stories.json')).toEqual({
      error: 'The Storybook build has no file ./Login.stories.json',
    });
  });

  it('rejects the import with a clear error when an importer has no importModule export', async () => {
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue('/virtual/missing-export');
    vi.doMock('/virtual/missing-export/Button.stories.js', () => ({ Primary: {} }));
    // A real module reads a missing export as undefined, while a mock throws on an export its
    // factory doesn't define
    vi.doMock('/virtual/missing-export/importer.js', () => ({
      load() {},
      importModule: undefined,
    }));

    const code = generateImportFnScriptCode(index, ['/virtual/missing-export/importer.js']);
    cwd.mockRestore();

    const { importFn } = await importGeneratedCode(code);

    await expect(importFn('./Button.stories.js')).rejects.toThrow(
      'The module importer /virtual/missing-export/importer.js does not export an importModule function'
    );
  });
});

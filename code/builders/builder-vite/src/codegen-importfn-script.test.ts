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

  it('should correctly map story paths when the Windows drive letter is lowercase', async () => {
    vi.spyOn(process, 'cwd').mockReturnValue('c:\\absolute\\path');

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

    // Regression test for https://github.com/storybookjs/storybook/issues/38062:
    // when Storybook is started from a lowercase Windows drive letter (e.g. `c:\...`),
    // the importers map must still be keyed by paths relative to the working directory.
    expect(result).toMatchInlineSnapshot(`
      "const importers = {
        \"./to/abs-story.js\": () => import(\"C:/absolute/path/to/abs-story.js\"),
        \"virtual:story.js\": () => import(\"virtual:story.js\")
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

  it('importFn returns what importModule makes of the file of the build', async () => {
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue('/virtual/wraps');
    vi.doMock('/virtual/wraps/Button.stories.js', () => ({ Primary: {} }));
    vi.doMock('/virtual/wraps/importer.js', () => ({
      importModule: (async (importPath, importFn) => ({
        ...(await importFn(importPath)),
        importPath,
      })) satisfies ImportModule,
    }));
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

    const code = generateImportFnScriptCode(index, '/virtual/wraps/importer.js');
    cwd.mockRestore();
    const { importFn } = await importGeneratedCode(code);

    expect(await importFn('./Button.stories.js')).toEqual({
      Primary: {},
      importPath: './Button.stories.js',
    });
  });

  it('importModule can return a module for a path the build never saw', async () => {
    vi.doMock('/virtual/replaces/importer.js', () => ({
      importModule: ((importPath, importFn) =>
        importPath.endsWith('.stories.json')
          ? { default: { title: 'Runtime' }, Story: {} }
          : importFn(importPath)) satisfies ImportModule,
    }));

    const { importFn } = await importGeneratedCode(
      generateImportFnScriptCode({ v: 5, entries: {} }, '/virtual/replaces/importer.js')
    );

    expect(await importFn('./archives/Login.stories.json')).toEqual({
      default: { title: 'Runtime' },
      Story: {},
    });
    await expect(importFn('./Unknown.stories.js')).rejects.toThrow(
      'The Storybook build has no file ./Unknown.stories.js'
    );
  });
});

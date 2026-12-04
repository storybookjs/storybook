import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ImportModule } from 'storybook/internal/types';

import { generateProjectAnnotationsCodeFromPreviews } from './codegen-project-annotations.ts';
import { importGeneratedCode } from './test-utils.ts';

const options = {
  previewAnnotations: ['/project/addon/preview.js'],
  previewFile: '/project/.storybook/preview.ts',
  projectRoot: '/project',
  frameworkName: 'frameworkName',
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('generateProjectAnnotationsCodeFromPreviews', () => {
  it('imports a CSF Next preview file as it is without a module importer', () => {
    expect(generateProjectAnnotationsCodeFromPreviews({ ...options, isCsf4: true }))
      .toMatchInlineSnapshot(`
      "import * as preview_2178760794 from "/project/.storybook/preview.ts";

      export function getProjectAnnotations(hmrPreviewAnnotationModules = []) {
        const preview = hmrPreviewAnnotationModules[0] ?? preview_2178760794;
        return preview.default.composed;
      }

      if (import.meta.hot) {
        import.meta.hot.accept(["/project/.storybook/preview.ts"], (previewAnnotationModules) => {
          // getProjectAnnotations has changed so we need to patch the new one in
          window?.__STORYBOOK_PREVIEW__?.onGetProjectAnnotationsChanged({
            getProjectAnnotations: () => getProjectAnnotations(previewAnnotationModules),
          });
        });
      }"
    `);
  });

  it('imports a CSF 3 preview file as it is without a module importer', () => {
    expect(generateProjectAnnotationsCodeFromPreviews({ ...options, isCsf4: false }))
      .toMatchInlineSnapshot(`
      "import { composeConfigs } from 'storybook/preview-api';

      import * as preview_3900539004 from "/project/addon/preview.js";
      import * as preview_2178760794 from "/project/.storybook/preview.ts";

      export function getProjectAnnotations(hmrPreviewAnnotationModules = []) {
        const configs = [
          hmrPreviewAnnotationModules[0] ?? preview_3900539004,
          hmrPreviewAnnotationModules[1] ?? preview_2178760794
        ];
        return composeConfigs(configs);
      }

      if (import.meta.hot) {
        import.meta.hot.accept(["/project/addon/preview.js","/project/.storybook/preview.ts"], (previewAnnotationModules) => {
          // getProjectAnnotations has changed so we need to patch the new one in
          window?.__STORYBOOK_PREVIEW__?.onGetProjectAnnotationsChanged({
            getProjectAnnotations: () => getProjectAnnotations(previewAnnotationModules),
          });
        });
      }"
    `);
  });
});

describe('generateProjectAnnotationsCodeFromPreviews with module importers', () => {
  it('evaluates the module importer before the project preview', async () => {
    const projectRoot = '/virtual/importer-initialization';
    const previewFile = `${projectRoot}/preview.js`;
    const importerFile = `${projectRoot}/importer.js`;
    let initialized = false;

    vi.doMock(importerFile, () => {
      initialized = true;
      return {
        importModule: ((path, importFn) => importFn(path)) satisfies ImportModule,
      };
    });
    vi.doMock(previewFile, () => {
      if (!initialized) {
        throw new Error('Project preview evaluated before the module importer');
      }
      return { default: { composed: { initialized } } };
    });

    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(projectRoot);
    const code = generateProjectAnnotationsCodeFromPreviews({
      ...options,
      previewAnnotations: [],
      previewFile,
      projectRoot,
      isCsf4: true,
      moduleImporters: [importerFile],
    });
    cwd.mockRestore();

    const { getProjectAnnotations } = await importGeneratedCode(code);
    expect(await getProjectAnnotations()).toEqual({ initialized: true });
  });

  it('loads a CSF Next preview file through the importModule function of the importer', () => {
    vi.spyOn(process, 'cwd').mockReturnValue('/project');

    const code = generateProjectAnnotationsCodeFromPreviews({
      ...options,
      isCsf4: true,
      moduleImporters: ['/project/importer.js'],
    });

    expect(code).toMatchInlineSnapshot(`
      "import * as preview_2178760794 from "/project/.storybook/preview.ts";

      import * as moduleImporter_0 from "/project/importer.js";

      function importModuleOf(moduleImporter, specifier) {
        if (typeof moduleImporter.importModule !== 'function') {
          throw new Error(\`The module importer \${specifier} does not export an importModule function\`);
        }
        return moduleImporter.importModule;
      }

      export async function getProjectAnnotations(hmrPreviewAnnotationModules = []) {
        const preview = await importModuleOf(moduleImporter_0, "/project/importer.js")("./.storybook/preview.ts", async (path) => path === "./.storybook/preview.ts" ? hmrPreviewAnnotationModules[0] ?? preview_2178760794 : Promise.reject(new Error(\`The preview file's importFn can't import \${path}\`)));
        return preview.default.composed;
      }

      if (import.meta.hot) {
        import.meta.hot.accept(["/project/.storybook/preview.ts"], (previewAnnotationModules) => {
          // getProjectAnnotations has changed so we need to patch the new one in
          window?.__STORYBOOK_PREVIEW__?.onGetProjectAnnotationsChanged({
            getProjectAnnotations: () => getProjectAnnotations(previewAnnotationModules),
          });
        });
      }"
    `);
  });

  it('loads a CSF 3 preview file through the importer, and no other preview annotation', () => {
    vi.spyOn(process, 'cwd').mockReturnValue('/project');

    expect(
      generateProjectAnnotationsCodeFromPreviews({
        ...options,
        isCsf4: false,
        moduleImporters: ['/project/importer.js'],
      })
    ).toMatchInlineSnapshot(`
      "import { composeConfigs } from 'storybook/preview-api';

      import * as preview_3900539004 from "/project/addon/preview.js";
      import * as preview_2178760794 from "/project/.storybook/preview.ts";

      import * as moduleImporter_0 from "/project/importer.js";

      function importModuleOf(moduleImporter, specifier) {
        if (typeof moduleImporter.importModule !== 'function') {
          throw new Error(\`The module importer \${specifier} does not export an importModule function\`);
        }
        return moduleImporter.importModule;
      }

      export async function getProjectAnnotations(hmrPreviewAnnotationModules = []) {
        const configs = [
          hmrPreviewAnnotationModules[0] ?? preview_3900539004,
          await importModuleOf(moduleImporter_0, "/project/importer.js")("./.storybook/preview.ts", async (path) => path === "./.storybook/preview.ts" ? hmrPreviewAnnotationModules[1] ?? preview_2178760794 : Promise.reject(new Error(\`The preview file's importFn can't import \${path}\`)))
        ];
        return composeConfigs(configs);
      }

      if (import.meta.hot) {
        import.meta.hot.accept(["/project/addon/preview.js","/project/.storybook/preview.ts"], (previewAnnotationModules) => {
          // getProjectAnnotations has changed so we need to patch the new one in
          window?.__STORYBOOK_PREVIEW__?.onGetProjectAnnotationsChanged({
            getProjectAnnotations: () => getProjectAnnotations(previewAnnotationModules),
          });
        });
      }"
    `);
  });

  it('loads no other preview annotation through the importer when the project has no preview file', () => {
    const withoutPreviewFile = { ...options, previewFile: undefined, isCsf4: false };

    expect(
      generateProjectAnnotationsCodeFromPreviews({
        ...withoutPreviewFile,
        moduleImporters: ['/project/importer.js'],
      })
    ).toBe(generateProjectAnnotationsCodeFromPreviews(withoutPreviewFile));
  });

  it('getProjectAnnotations reads the module importModule returns, also for an HMR module', async () => {
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue('/virtual/hmr');
    vi.doMock('/virtual/hmr/preview.js', () => ({ default: { composed: { from: 'file' } } }));
    vi.doMock('/virtual/hmr/importer.js', () => ({
      importModule: (async (importPath, importFn) => {
        const preview = await importFn(importPath);
        return { default: { composed: { ...preview.default.composed, importPath } } };
      }) satisfies ImportModule,
    }));

    const code = generateProjectAnnotationsCodeFromPreviews({
      previewAnnotations: [],
      previewFile: '/virtual/hmr/preview.js',
      projectRoot: '/virtual/hmr',
      frameworkName: 'frameworkName',
      isCsf4: true,
      moduleImporters: ['/virtual/hmr/importer.js'],
    });
    cwd.mockRestore();

    const { getProjectAnnotations } = await importGeneratedCode(code);
    const hmrModule = { default: { composed: { from: 'hmr' } } };

    expect(await getProjectAnnotations()).toEqual({
      from: 'file',
      importPath: './preview.js',
    });
    expect(await getProjectAnnotations([hmrModule])).toEqual({
      from: 'hmr',
      importPath: './preview.js',
    });
  });

  it('imports the preview file through the chain, the last importer first', async () => {
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue('/virtual/chain');
    const importer =
      (name: string): ImportModule =>
      async (importPath, importFn) => {
        const preview = await importFn(importPath);
        return { default: { composed: { order: [...preview.default.composed.order, name] } } };
      };
    vi.doMock('/virtual/chain/preview.js', () => ({ default: { composed: { order: ['file'] } } }));
    vi.doMock('/virtual/chain/framework.js', () => ({ importModule: importer('framework') }));
    vi.doMock('/virtual/chain/project.js', () => ({ importModule: importer('project') }));

    const code = generateProjectAnnotationsCodeFromPreviews({
      previewAnnotations: [],
      previewFile: '/virtual/chain/preview.js',
      projectRoot: '/virtual/chain',
      frameworkName: 'frameworkName',
      isCsf4: true,
      moduleImporters: ['/virtual/chain/framework.js', '/virtual/chain/project.js'],
    });
    cwd.mockRestore();

    const { getProjectAnnotations } = await importGeneratedCode(code);

    // The project's importer is asked first, so it sees what the framework's made of the file
    expect(await getProjectAnnotations()).toEqual({ order: ['file', 'framework', 'project'] });
  });

  it("rejects a path other than the preview file in the preview file's importFn", async () => {
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue('/virtual/other-path');
    vi.doMock('/virtual/other-path/preview.js', () => ({ default: { composed: {} } }));
    vi.doMock('/virtual/other-path/importer.js', () => ({
      importModule: ((_importPath, importFn) => importFn('./elsewhere.js')) satisfies ImportModule,
    }));

    const code = generateProjectAnnotationsCodeFromPreviews({
      previewAnnotations: [],
      previewFile: '/virtual/other-path/preview.js',
      projectRoot: '/virtual/other-path',
      frameworkName: 'frameworkName',
      isCsf4: true,
      moduleImporters: ['/virtual/other-path/importer.js'],
    });
    cwd.mockRestore();

    const { getProjectAnnotations } = await importGeneratedCode(code);

    await expect(getProjectAnnotations()).rejects.toThrow(
      "The preview file's importFn can't import ./elsewhere.js"
    );
  });

  it('skips an undefined preview annotation of a preset', () => {
    const code = generateProjectAnnotationsCodeFromPreviews({
      ...options,
      previewAnnotations: ['/project/addon/preview.js', undefined],
      isCsf4: false,
    });

    expect(code).toBe(generateProjectAnnotationsCodeFromPreviews({ ...options, isCsf4: false }));
  });
});

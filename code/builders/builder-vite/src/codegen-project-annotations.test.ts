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

  it('skips an undefined preview annotation of a preset', () => {
    const code = generateProjectAnnotationsCodeFromPreviews({
      ...options,
      previewAnnotations: ['/project/addon/preview.js', undefined],
      isCsf4: false,
    });

    expect(code).toBe(generateProjectAnnotationsCodeFromPreviews({ ...options, isCsf4: false }));
  });
});

describe('generateProjectAnnotationsCodeFromPreviews with a module importer', () => {
  it('loads a CSF Next preview file through the importModule function of the importer', () => {
    vi.spyOn(process, 'cwd').mockReturnValue('/project');

    const code = generateProjectAnnotationsCodeFromPreviews({
      ...options,
      isCsf4: true,
      moduleImporter: '/project/importer.js',
    });

    expect(code).toMatchInlineSnapshot(`
      "import * as moduleImporter from "/project/importer.js";
      import * as preview_2178760794 from "/project/.storybook/preview.ts";

      function importModule(importPath, importFn) {
        if (typeof moduleImporter.importModule !== 'function') {
          throw new Error("The module importer /project/importer.js does not export an importModule function");
        }
        return moduleImporter.importModule(importPath, importFn);
      }

      export async function getProjectAnnotations(hmrPreviewAnnotationModules = []) {
        const preview = await importModule("./.storybook/preview.ts", async (path) => path === "./.storybook/preview.ts" ? hmrPreviewAnnotationModules[0] ?? preview_2178760794 : Promise.reject(new Error(\`The preview file's importFn can't import \${path}\`)));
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
        moduleImporter: '/project/importer.js',
      })
    ).toMatchInlineSnapshot(`
      "import * as moduleImporter from "/project/importer.js";
      import { composeConfigs } from 'storybook/preview-api';

      import * as preview_3900539004 from "/project/addon/preview.js";
      import * as preview_2178760794 from "/project/.storybook/preview.ts";

      function importModule(importPath, importFn) {
        if (typeof moduleImporter.importModule !== 'function') {
          throw new Error("The module importer /project/importer.js does not export an importModule function");
        }
        return moduleImporter.importModule(importPath, importFn);
      }

      export async function getProjectAnnotations(hmrPreviewAnnotationModules = []) {
        const configs = [
          hmrPreviewAnnotationModules[0] ?? preview_3900539004,
          await importModule("./.storybook/preview.ts", async (path) => path === "./.storybook/preview.ts" ? hmrPreviewAnnotationModules[1] ?? preview_2178760794 : Promise.reject(new Error(\`The preview file's importFn can't import \${path}\`)))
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
        moduleImporter: '/project/importer.js',
      })
    ).toBe(generateProjectAnnotationsCodeFromPreviews(withoutPreviewFile));
  });

  it.each([{ isCsf4: true }, { isCsf4: false }])(
    'evaluates the module importer before the preview file and the preview annotations (isCsf4: $isCsf4)',
    async ({ isCsf4 }) => {
      const projectRoot = `/virtual/evaluation-order-${isCsf4}`;
      const evaluated: string[] = [];
      vi.doMock(`${projectRoot}/importer.js`, () => {
        evaluated.push('importer');
        return {
          importModule: ((importPath, importFn) => importFn(importPath)) satisfies ImportModule,
        };
      });
      vi.doMock(`${projectRoot}/addon-preview.js`, () => {
        evaluated.push('addon');
        return {};
      });
      vi.doMock(`${projectRoot}/preview.js`, () => {
        evaluated.push('preview');
        return { default: { composed: {} } };
      });

      const cwd = vi.spyOn(process, 'cwd').mockReturnValue(projectRoot);
      const code = generateProjectAnnotationsCodeFromPreviews({
        previewAnnotations: [`${projectRoot}/addon-preview.js`],
        previewFile: `${projectRoot}/preview.js`,
        projectRoot,
        frameworkName: 'frameworkName',
        isCsf4,
        moduleImporter: `${projectRoot}/importer.js`,
      });
      cwd.mockRestore();

      await importGeneratedCode(code);

      expect(evaluated[0]).toBe('importer');
      expect(evaluated).toContain('preview');
    }
  );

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
      moduleImporter: '/virtual/hmr/importer.js',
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

  it('composes a CSF 3 preview file that importModule returns with the other preview annotations', async () => {
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue('/virtual/csf3');
    vi.doMock('/virtual/csf3/addon-preview.js', () => ({}));
    vi.doMock('/virtual/csf3/preview.js', () => ({ parameters: { from: 'file' } }));
    vi.doMock('/virtual/csf3/importer.js', () => ({
      importModule: (async (importPath, importFn) => {
        const preview = await importFn(importPath);
        return { parameters: { ...preview.parameters, importPath } };
      }) satisfies ImportModule,
    }));

    const code = generateProjectAnnotationsCodeFromPreviews({
      previewAnnotations: ['/virtual/csf3/addon-preview.js'],
      previewFile: '/virtual/csf3/preview.js',
      projectRoot: '/virtual/csf3',
      frameworkName: 'frameworkName',
      isCsf4: false,
      moduleImporter: '/virtual/csf3/importer.js',
    });
    cwd.mockRestore();

    const { getProjectAnnotations } = await importGeneratedCode(code);

    // composeConfigs reads exports a mocked module doesn't define, so the addon's module is given
    // as an HMR update would give it, and the preview file is the one of the first import
    const annotations = await getProjectAnnotations([{ parameters: { addon: true } }]);

    expect(annotations.parameters).toEqual({
      addon: true,
      from: 'file',
      importPath: './preview.js',
    });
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
      moduleImporter: '/virtual/other-path/importer.js',
    });
    cwd.mockRestore();

    const { getProjectAnnotations } = await importGeneratedCode(code);

    await expect(getProjectAnnotations()).rejects.toThrow(
      "The preview file's importFn can't import ./elsewhere.js"
    );
  });
});

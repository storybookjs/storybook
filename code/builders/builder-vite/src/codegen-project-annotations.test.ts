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
      "import { composeConfigs } from 'storybook/internal/preview-api/portable';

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

describe('generateProjectAnnotationsCodeFromPreviews with a module importer', () => {
  it.each([
    { isCsf4: true, preview: (parameters: object) => ({ default: { composed: { parameters } } }) },
    { isCsf4: false, preview: (parameters: object) => ({ parameters }) },
  ])(
    'evaluates the importer before the preview file, and reads the module importModule returns, also after HMR (isCsf4: $isCsf4)',
    async ({ isCsf4, preview }) => {
      const projectRoot = `/virtual/through-importer-${isCsf4}`;
      const evaluated: string[] = [];
      vi.doMock(`${projectRoot}/preview.js`, () => {
        evaluated.push('preview');
        return preview({ from: 'file' });
      });
      vi.doMock(`${projectRoot}/importer.js`, () => {
        evaluated.push('importer');
        return {
          importModule: (async (importPath, importFn) => {
            const module = await importFn(importPath);
            const { parameters } = isCsf4 ? module.default.composed : module;
            return preview({ ...parameters, importPath });
          }) satisfies ImportModule,
        };
      });

      const cwd = vi.spyOn(process, 'cwd').mockReturnValue(projectRoot);
      const code = generateProjectAnnotationsCodeFromPreviews({
        previewAnnotations: [],
        previewFile: `${projectRoot}/preview.js`,
        projectRoot,
        frameworkName: 'frameworkName',
        isCsf4,
        moduleImporter: `${projectRoot}/importer.js`,
      });
      cwd.mockRestore();
      const { getProjectAnnotations } = await importGeneratedCode(code);

      expect(evaluated).toEqual(['importer', 'preview']);
      expect((await getProjectAnnotations()).parameters).toEqual({
        from: 'file',
        importPath: './preview.js',
      });
      expect((await getProjectAnnotations([preview({ from: 'hmr' })])).parameters).toEqual({
        from: 'hmr',
        importPath: './preview.js',
      });
    }
  );
});

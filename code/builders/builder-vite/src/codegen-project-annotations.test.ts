import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { definePreview } from 'storybook/internal/csf';
import type {
  DecoratorFunction,
  ImportModule,
  ModuleExports,
  NormalizedProjectAnnotations,
  Options,
} from 'storybook/internal/types';

import { join } from 'pathe';

import { withSharedAddon } from './__testfixtures__/csf4-preview/shared/addon.ts';
import { withLegacyPreview } from './__testfixtures__/csf4-preview/legacy/preview.ts';
import { withPresetAddon } from './__testfixtures__/csf4-preview/preset-addon/preview.ts';
import { withPresetTheme } from './__testfixtures__/csf4-preview/preset-theme/preview.ts';
import {
  generateProjectAnnotationsCode,
  generateProjectAnnotationsCodeFromPreviews,
} from './codegen-project-annotations.ts';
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

type GetProjectAnnotations = (
  hmrPreviewAnnotationModules?: (ModuleExports | undefined)[]
) => NormalizedProjectAnnotations | Promise<NormalizedProjectAnnotations>;

const fixtures = join(import.meta.dirname, '__testfixtures__', 'csf4-preview');
const presetAddon = join(fixtures, 'preset-addon', 'preview.ts');
const presetTheme = join(fixtures, 'preset-theme', 'preview.ts');
const presetPreview = join(fixtures, 'preset-preview', 'preview.ts');

const backgroundOptions = {
  light: { name: 'Light', value: '#fff' },
  dark: { name: 'Dark', value: '#000' },
};

const withUpdatedPreview: DecoratorFunction = (storyFn) => storyFn();
const withUpdatedPreset: DecoratorFunction = (storyFn) => storyFn();

const updatedPreset = { decorators: [withUpdatedPreset], parameters: { updatedPreset: true } };

const updatedPreview = () => ({
  default: definePreview({
    decorators: [withUpdatedPreview],
    parameters: { updatedPreview: true },
    initialGlobals: { backgrounds: { value: 'dark' } },
  }),
});

// The preset preview annotations come before the preview file, so its index moves with them.
// Decorators compose in reverse file order.
const presetCases = [
  {
    name: 'no presets',
    previewAnnotations: [] as string[],
    parameters: {},
    decorators: [] as DecoratorFunction[],
  },
  {
    name: 'one preset',
    previewAnnotations: [presetAddon],
    parameters: { presetAddon: true },
    decorators: [withPresetAddon],
  },
  {
    name: 'two presets',
    previewAnnotations: [presetAddon, presetTheme],
    parameters: { presetAddon: true, presetTheme: true },
    decorators: [withPresetTheme, withPresetAddon],
  },
];

// The expected annotations once the first preset is replaced by updatedPreset
const updatedPresetCases = [
  {
    name: 'one preset',
    previewAnnotations: [presetAddon],
    parameters: { updatedPreset: true },
    decorators: [withUpdatedPreset],
  },
  {
    name: 'two presets',
    previewAnnotations: [presetAddon, presetTheme],
    parameters: { updatedPreset: true, presetTheme: true },
    decorators: [withPresetTheme, withUpdatedPreset],
  },
];

beforeEach(() => {
  // definePreview assigns its composed annotations to this global
  vi.stubGlobal('globalProjectAnnotations', undefined);
});

let moduleImporterCount = 0;

// Each importer gets its own path, because a generated module with the same code is imported once
function mockModuleImporter(importModule: ImportModule): string {
  const moduleImporter = `/virtual/module-importer-${++moduleImporterCount}.js`;
  vi.doMock(moduleImporter, () => ({ importModule }));
  return moduleImporter;
}

async function loadGetProjectAnnotations(
  configDir: string,
  previewAnnotations: string[],
  moduleImporter?: string
): Promise<GetProjectAnnotations> {
  const presetValues: Record<string, unknown> = {
    framework: 'test-framework',
    previewAnnotations,
    internal_moduleImporter: moduleImporter,
  };
  const storybookOptions = {
    configDir: join(fixtures, configDir),
    presets: { apply: async (name: string) => presetValues[name] },
  } as unknown as Options;

  vi.spyOn(process, 'cwd').mockReturnValue(fixtures);
  const code = await generateProjectAnnotationsCode(storybookOptions, fixtures);
  vi.mocked(process.cwd).mockRestore();
  const { getProjectAnnotations } = await importGeneratedCode(code);
  return getProjectAnnotations;
}

async function loadProjectAnnotations(
  configDir: string,
  previewAnnotations: string[],
  moduleImporter?: string
): Promise<NormalizedProjectAnnotations> {
  const getProjectAnnotations = await loadGetProjectAnnotations(
    configDir,
    previewAnnotations,
    moduleImporter
  );
  return getProjectAnnotations();
}

function expectNoPresetAnnotations(annotations: NormalizedProjectAnnotations) {
  expect(annotations.parameters).not.toHaveProperty('presetAddon');
  expect(annotations.parameters).not.toHaveProperty('presetTheme');
  expect(annotations.decorators).not.toContain(withPresetAddon);
  expect(annotations.decorators).not.toContain(withPresetTheme);
}

function expectUpdatedPreview(annotations: NormalizedProjectAnnotations) {
  expect(annotations.initialGlobals).toMatchObject({ backgrounds: { value: 'dark' } });
  expect(annotations.parameters).toMatchObject({ updatedPreview: true });
  expect(annotations.parameters).not.toHaveProperty('sharedAddon');
  expect(annotations.decorators).toContain(withUpdatedPreview);
  expect(annotations.decorators).not.toContain(withSharedAddon);
  expectNoPresetAnnotations(annotations);
}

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
          const preview = configs[1].default;
          return preview != null && typeof preview === 'object' && preview._tag === 'Preview'
            ? preview.composed : composeConfigs(configs);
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

describe('generateProjectAnnotationsCode', () => {
  describe.each(presetCases)('with $name', ({ previewAnnotations, parameters, decorators }) => {
    it('composes a preview that calls definePreview directly', async () => {
      const annotations = await loadProjectAnnotations('shared', previewAnnotations);

      expect(annotations.initialGlobals).toMatchObject({ backgrounds: { value: 'light' } });
      expect(annotations.parameters).toMatchObject({
        backgrounds: { options: backgroundOptions },
        sharedAddon: true,
      });
      expect(annotations.decorators).toContain(withSharedAddon);
      expectNoPresetAnnotations(annotations);
    });

    it.each([
      ['re-exports', 'reexport'],
      ['imports and exports', 'reimport'],
    ])('composes a preview that %s a definePreview from a shared module', async (_, configDir) => {
      const shared = await loadProjectAnnotations('shared', previewAnnotations);
      const annotations = await loadProjectAnnotations(configDir, previewAnnotations);

      expect(annotations.initialGlobals).toEqual(shared.initialGlobals);
      expect(annotations.initialGlobals).toMatchObject({ backgrounds: { value: 'light' } });
      expect(annotations.parameters).toEqual(shared.parameters);
      expect(annotations.decorators).toEqual(shared.decorators);
      expect(annotations.decorators).toContain(withSharedAddon);
      expectNoPresetAnnotations(annotations);
    });

    it('composes a CSF 3 preview with the preset preview annotations', async () => {
      const annotations = await loadProjectAnnotations('legacy', previewAnnotations);

      expect(annotations.initialGlobals).toEqual({ backgrounds: { value: 'light' } });
      expect(annotations.parameters).toEqual({
        ...parameters,
        backgrounds: { options: backgroundOptions },
      });
      expect(annotations.decorators).toEqual([withLegacyPreview, ...decorators]);
    });

    it('composes the preset preview annotations when there is no preview file', async () => {
      // The fixtures root holds no preview file
      const annotations = await loadProjectAnnotations('.', previewAnnotations);

      expect(annotations.parameters).toEqual(parameters);
      expect(annotations.decorators).toEqual(decorators);
    });

    it('composes the preset preview annotations when there is no preview file and a preset default-exports a definePreview', async () => {
      const annotations = await loadProjectAnnotations('.', [...previewAnnotations, presetPreview]);

      expect(annotations.parameters).toEqual(parameters);
      expect(annotations.decorators).toEqual(decorators);
    });
  });

  it('composes empty project annotations when there are no preview annotations', async () => {
    const annotations = await loadProjectAnnotations('.', []);

    expect(annotations.parameters).toEqual({});
    expect(annotations.decorators).toEqual([]);
    expect(annotations.initialGlobals).toEqual({});
  });
});

describe('getProjectAnnotations with HMR-updated modules', () => {
  describe.each(presetCases)('with $name', ({ previewAnnotations, parameters, decorators }) => {
    // HMR passes one module per accepted path, undefined for each path that was not updated
    const presetsNotUpdated = previewAnnotations.map(() => undefined);

    it('returns the composed annotations of an updated preview that calls definePreview directly', async () => {
      const getProjectAnnotations = await loadGetProjectAnnotations('shared', previewAnnotations);

      // A preview that calls definePreview directly is the only accepted path
      expectUpdatedPreview(await getProjectAnnotations([updatedPreview()]));
    });

    it.each([
      ['re-exports', 'reexport'],
      ['imports and exports', 'reimport'],
    ])(
      'returns the composed annotations of an updated preview that %s a definePreview',
      async (_, configDir) => {
        const getProjectAnnotations = await loadGetProjectAnnotations(
          configDir,
          previewAnnotations
        );

        expect((await getProjectAnnotations()).initialGlobals).toMatchObject({
          backgrounds: { value: 'light' },
        });
        expectUpdatedPreview(await getProjectAnnotations([...presetsNotUpdated, updatedPreview()]));
      }
    );

    it('composes an updated CSF 3 preview with the preset preview annotations', async () => {
      const getProjectAnnotations = await loadGetProjectAnnotations('legacy', previewAnnotations);
      const annotations = await getProjectAnnotations([
        ...presetsNotUpdated,
        {
          decorators: [withUpdatedPreview],
          parameters: { updatedPreview: true },
          initialGlobals: { backgrounds: { value: 'dark' } },
        },
      ]);

      expect(annotations.initialGlobals).toEqual({ backgrounds: { value: 'dark' } });
      expect(annotations.parameters).toEqual({ ...parameters, updatedPreview: true });
      expect(annotations.decorators).toEqual([withUpdatedPreview, ...decorators]);
    });
  });

  describe.each(updatedPresetCases)(
    'with $name',
    ({ previewAnnotations, parameters, decorators }) => {
      const updatedFirstPreset = [
        updatedPreset,
        ...previewAnnotations.slice(1).map(() => undefined),
      ];

      it.each([
        ['re-exports', 'reexport'],
        ['imports and exports', 'reimport'],
      ])(
        'keeps the composed annotations of a preview that %s a definePreview when only a preset is updated',
        async (_, configDir) => {
          const getProjectAnnotations = await loadGetProjectAnnotations(
            configDir,
            previewAnnotations
          );
          const initial = await getProjectAnnotations();
          const annotations = await getProjectAnnotations([...updatedFirstPreset, undefined]);

          expect(annotations).toBe(initial);
          expect(annotations.decorators).toContain(withSharedAddon);
          expect(annotations.decorators).not.toContain(withUpdatedPreset);
        }
      );

      it('composes an updated preset with a CSF 3 preview', async () => {
        const getProjectAnnotations = await loadGetProjectAnnotations('legacy', previewAnnotations);
        const annotations = await getProjectAnnotations([...updatedFirstPreset, undefined]);

        expect(annotations.initialGlobals).toEqual({ backgrounds: { value: 'light' } });
        expect(annotations.parameters).toEqual({
          ...parameters,
          backgrounds: { options: backgroundOptions },
        });
        expect(annotations.decorators).toEqual([withLegacyPreview, ...decorators]);
      });

      it('composes an updated preset when there is no preview file', async () => {
        const getProjectAnnotations = await loadGetProjectAnnotations('.', previewAnnotations);
        const annotations = await getProjectAnnotations(updatedFirstPreset);

        expect(annotations.parameters).toEqual(parameters);
        expect(annotations.decorators).toEqual(decorators);
      });
    }
  );

  it('composes named exports from an updated preset with a definePreview default when there is no user preview', async () => {
    const getProjectAnnotations = await loadGetProjectAnnotations('.', [
      presetAddon,
      presetPreview,
    ]);
    const annotations = await getProjectAnnotations([
      undefined,
      { ...updatedPreset, ...updatedPreview() },
    ]);

    expect(annotations.parameters).toEqual({ presetAddon: true, updatedPreset: true });
    expect(annotations.decorators).toEqual([withUpdatedPreset, withPresetAddon]);
  });
});

describe('getProjectAnnotations with a module importer', () => {
  describe.each(presetCases)('with $name', ({ previewAnnotations, parameters, decorators }) => {
    const presetsNotUpdated = previewAnnotations.map(() => undefined);

    it.each([
      ['re-exports', 'reexport'],
      ['imports and exports', 'reimport'],
    ])(
      'returns the composed annotations of the definePreview the importer returns for a preview that %s a definePreview',
      async (_, configDir) => {
        const moduleImporter = mockModuleImporter(() => updatedPreview());

        expectUpdatedPreview(
          await loadProjectAnnotations(configDir, previewAnnotations, moduleImporter)
        );
      }
    );

    it('composes the CSF 3 preview the importer returns for a preview that re-exports a definePreview with the preset preview annotations', async () => {
      const moduleImporter = mockModuleImporter(() => ({
        decorators: [withUpdatedPreview],
        parameters: { updatedPreview: true },
        initialGlobals: { backgrounds: { value: 'dark' } },
      }));
      const annotations = await loadProjectAnnotations(
        'reexport',
        previewAnnotations,
        moduleImporter
      );

      expect(annotations.initialGlobals).toEqual({ backgrounds: { value: 'dark' } });
      expect(annotations.parameters).toEqual({ ...parameters, updatedPreview: true });
      expect(annotations.decorators).toEqual([withUpdatedPreview, ...decorators]);
    });

    it('returns the composed annotations of the definePreview the importer returns for a CSF 3 preview', async () => {
      const moduleImporter = mockModuleImporter(() => updatedPreview());

      expectUpdatedPreview(
        await loadProjectAnnotations('legacy', previewAnnotations, moduleImporter)
      );
    });

    it.each([
      ['re-exports', 'reexport'],
      ['imports and exports', 'reimport'],
    ])(
      'passes the HMR-updated module of a preview that %s a definePreview through the importer',
      async (_, configDir) => {
        const importPaths: string[] = [];
        const moduleImporter = mockModuleImporter((importPath, importFn) => {
          importPaths.push(importPath);
          return importFn(importPath);
        });
        const getProjectAnnotations = await loadGetProjectAnnotations(
          configDir,
          previewAnnotations,
          moduleImporter
        );

        const initial = await getProjectAnnotations();
        expect(initial.parameters).toMatchObject({ sharedAddon: true });
        expect(initial.decorators).toContain(withSharedAddon);
        expectNoPresetAnnotations(initial);

        expectUpdatedPreview(await getProjectAnnotations([...presetsNotUpdated, updatedPreview()]));
        expect(importPaths).toEqual([`./${configDir}/preview.ts`, `./${configDir}/preview.ts`]);
      }
    );
  });

  it('composes the preset preview annotations without calling the importer when there is no preview file and a preset default-exports a definePreview', async () => {
    const importModule = vi.fn<ImportModule>(() => updatedPreview());
    const annotations = await loadProjectAnnotations(
      '.',
      [presetAddon, presetPreview],
      mockModuleImporter(importModule)
    );

    expect(annotations.parameters).toEqual({ presetAddon: true });
    expect(annotations.decorators).toEqual([withPresetAddon]);
    expect(importModule).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { definePreview } from 'storybook/internal/csf';
import type {
  DecoratorFunction,
  ModuleExports,
  NormalizedProjectAnnotations,
  Options,
} from 'storybook/internal/types';

import { join } from 'pathe';

import { withSharedAddon } from './__testfixtures__/csf4-preview/shared/addon.ts';
import { withLegacyPreview } from './__testfixtures__/csf4-preview/legacy/preview.ts';
import { withPresetAddon } from './__testfixtures__/csf4-preview/preset-addon/preview.ts';
import { generateProjectAnnotationsCode } from './codegen-project-annotations.ts';
import { importGeneratedCode } from './test-utils.ts';

type GetProjectAnnotations = (
  hmrPreviewAnnotationModules?: (ModuleExports | undefined)[]
) => NormalizedProjectAnnotations;

const fixtures = join(import.meta.dirname, '__testfixtures__', 'csf4-preview');
const presetAddon = join(fixtures, 'preset-addon', 'preview.ts');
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

beforeEach(() => {
  // definePreview assigns its composed annotations to this global
  vi.stubGlobal('globalProjectAnnotations', undefined);
});

async function loadGetProjectAnnotations(
  configDir: string,
  previewAnnotations = [presetAddon]
): Promise<GetProjectAnnotations> {
  const presetValues: Record<string, unknown> = {
    framework: 'test-framework',
    previewAnnotations,
  };
  const options = {
    configDir: join(fixtures, configDir),
    presets: { apply: async (name: string) => presetValues[name] },
  } as unknown as Options;

  const code = await generateProjectAnnotationsCode(options, fixtures);
  const { getProjectAnnotations } = await importGeneratedCode(code);
  return getProjectAnnotations;
}

async function loadProjectAnnotations(
  configDir: string,
  previewAnnotations?: string[]
): Promise<NormalizedProjectAnnotations> {
  const getProjectAnnotations = await loadGetProjectAnnotations(configDir, previewAnnotations);
  return getProjectAnnotations();
}

function expectUpdatedPreview(annotations: NormalizedProjectAnnotations) {
  expect(annotations.initialGlobals).toMatchObject({ backgrounds: { value: 'dark' } });
  expect(annotations.parameters).toMatchObject({ updatedPreview: true });
  expect(annotations.parameters).not.toHaveProperty('sharedAddon');
  expect(annotations.parameters).not.toHaveProperty('presetAddon');
  expect(annotations.decorators).toContain(withUpdatedPreview);
  expect(annotations.decorators).not.toContain(withSharedAddon);
  expect(annotations.decorators).not.toContain(withPresetAddon);
}

describe('generateProjectAnnotationsCode', () => {
  it('composes a preview that calls definePreview directly', async () => {
    const annotations = await loadProjectAnnotations('shared');

    expect(annotations.initialGlobals).toMatchObject({ backgrounds: { value: 'light' } });
    expect(annotations.parameters).toMatchObject({
      backgrounds: { options: backgroundOptions },
      sharedAddon: true,
    });
    expect(annotations.parameters).not.toHaveProperty('presetAddon');
    expect(annotations.decorators).toContain(withSharedAddon);
    expect(annotations.decorators).not.toContain(withPresetAddon);
  });

  it.each([
    ['re-exports', 'reexport'],
    ['imports and exports', 'reimport'],
  ])('composes a preview that %s a definePreview from a shared module', async (_, configDir) => {
    const shared = await loadProjectAnnotations('shared');
    const annotations = await loadProjectAnnotations(configDir);

    expect(annotations.initialGlobals).toEqual(shared.initialGlobals);
    expect(annotations.initialGlobals).toMatchObject({ backgrounds: { value: 'light' } });
    expect(annotations.parameters).toEqual(shared.parameters);
    expect(annotations.decorators).toEqual(shared.decorators);
    expect(annotations.decorators).toContain(withSharedAddon);
    expect(annotations.decorators).not.toContain(withPresetAddon);
  });

  it('composes a CSF 3 preview with the preset preview annotations', async () => {
    const annotations = await loadProjectAnnotations('legacy');

    expect(annotations.initialGlobals).toEqual({ backgrounds: { value: 'light' } });
    expect(annotations.parameters).toEqual({
      presetAddon: true,
      backgrounds: { options: backgroundOptions },
    });
    expect(annotations.decorators).toEqual([withLegacyPreview, withPresetAddon]);
  });

  it('composes the preset preview annotations when there is no preview file', async () => {
    // The fixtures root holds no preview file
    const annotations = await loadProjectAnnotations('.');

    expect(annotations.parameters).toEqual({ presetAddon: true });
    expect(annotations.decorators).toEqual([withPresetAddon]);
  });

  it('composes the preset preview annotations when there is no preview file and a preset default-exports a definePreview', async () => {
    const annotations = await loadProjectAnnotations('.', [presetAddon, presetPreview]);

    expect(annotations.parameters).toEqual({ presetAddon: true });
    expect(annotations.decorators).toEqual([withPresetAddon]);
  });

  it('composes empty project annotations when there are no preview annotations', async () => {
    const annotations = await loadProjectAnnotations('.', []);

    expect(annotations.parameters).toEqual({});
    expect(annotations.decorators).toEqual([]);
    expect(annotations.initialGlobals).toEqual({});
  });
});

describe('getProjectAnnotations with HMR-updated modules', () => {
  it('returns the composed annotations of an updated preview that calls definePreview directly', async () => {
    const getProjectAnnotations = await loadGetProjectAnnotations('shared');

    expectUpdatedPreview(getProjectAnnotations([updatedPreview()]));
  });

  it.each([
    ['re-exports', 'reexport'],
    ['imports and exports', 'reimport'],
  ])(
    'returns the composed annotations of an updated preview that %s a definePreview',
    async (_, configDir) => {
      const getProjectAnnotations = await loadGetProjectAnnotations(configDir);

      expectUpdatedPreview(getProjectAnnotations([undefined, updatedPreview()]));
    }
  );

  it.each([
    ['re-exports', 'reexport'],
    ['imports and exports', 'reimport'],
  ])(
    'keeps the composed annotations of a preview that %s a definePreview when only a preset is updated',
    async (_, configDir) => {
      const getProjectAnnotations = await loadGetProjectAnnotations(configDir);
      const initial = getProjectAnnotations();
      const annotations = getProjectAnnotations([updatedPreset, undefined]);

      expect(annotations).toBe(initial);
      expect(annotations.decorators).toContain(withSharedAddon);
      expect(annotations.decorators).not.toContain(withUpdatedPreset);
    }
  );

  it('composes an updated CSF 3 preview with the preset preview annotations', async () => {
    const getProjectAnnotations = await loadGetProjectAnnotations('legacy');
    const annotations = getProjectAnnotations([
      undefined,
      {
        decorators: [withUpdatedPreview],
        parameters: { updatedPreview: true },
        initialGlobals: { backgrounds: { value: 'dark' } },
      },
    ]);

    expect(annotations.initialGlobals).toEqual({ backgrounds: { value: 'dark' } });
    expect(annotations.parameters).toEqual({ presetAddon: true, updatedPreview: true });
    expect(annotations.decorators).toEqual([withUpdatedPreview, withPresetAddon]);
  });

  it('composes an updated preset with a CSF 3 preview', async () => {
    const getProjectAnnotations = await loadGetProjectAnnotations('legacy');
    const annotations = getProjectAnnotations([updatedPreset, undefined]);

    expect(annotations.initialGlobals).toEqual({ backgrounds: { value: 'light' } });
    expect(annotations.parameters).toEqual({
      updatedPreset: true,
      backgrounds: { options: backgroundOptions },
    });
    expect(annotations.decorators).toEqual([withLegacyPreview, withUpdatedPreset]);
  });

  it('composes an updated preset when there is no preview file', async () => {
    const getProjectAnnotations = await loadGetProjectAnnotations('.');
    const annotations = getProjectAnnotations([updatedPreset]);

    expect(annotations.parameters).toEqual({ updatedPreset: true });
    expect(annotations.decorators).toEqual([withUpdatedPreset]);
  });
});

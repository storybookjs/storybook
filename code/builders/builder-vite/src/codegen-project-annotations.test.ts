import { describe, expect, it } from 'vitest';

import type { NormalizedProjectAnnotations, Options } from 'storybook/internal/types';

import { join } from 'pathe';

import { withSharedAddon } from './__testfixtures__/csf4-preview/shared/addon.ts';
import { withLegacyPreview } from './__testfixtures__/csf4-preview/legacy/preview.ts';
import { withPresetAddon } from './__testfixtures__/csf4-preview/preset-addon/preview.ts';
import { generateProjectAnnotationsCode } from './codegen-project-annotations.ts';
import { importGeneratedCode } from './test-utils.ts';

const fixtures = join(import.meta.dirname, '__testfixtures__', 'csf4-preview');

const backgroundOptions = {
  light: { name: 'Light', value: '#fff' },
  dark: { name: 'Dark', value: '#000' },
};

async function loadProjectAnnotations(configDir: string): Promise<NormalizedProjectAnnotations> {
  const presetValues: Record<string, unknown> = {
    framework: 'test-framework',
    previewAnnotations: [join(fixtures, 'preset-addon', 'preview.ts')],
  };
  const options = {
    configDir: join(fixtures, configDir),
    presets: { apply: async (name: string) => presetValues[name] },
  } as unknown as Options;

  const code = await generateProjectAnnotationsCode(options, fixtures);
  const { getProjectAnnotations } = await importGeneratedCode(code);
  return getProjectAnnotations();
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
});

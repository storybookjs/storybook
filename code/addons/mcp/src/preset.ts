import path from 'node:path';

import type { PresetPropertyFn, StorybookConfigRaw } from 'storybook/internal/types';

import type { AddonOptionsInput } from './types.ts';

export const previewAnnotations: PresetPropertyFn<'previewAnnotations'> = async (
  existingAnnotations = []
) => {
  return [...existingAnnotations, path.join(import.meta.dirname, 'preview.js')];
};

// Only the dev server needs the MCP server, so other commands skip loading it.
export const experimental_devServer: PresetPropertyFn<
  'experimental_devServer',
  StorybookConfigRaw,
  AddonOptionsInput
> = async (app, options) => (await import('./dev-server.ts')).experimental_devServer(app, options);

export const features: PresetPropertyFn<'features'> = async (existingFeatures) => {
  return {
    ...existingFeatures,
    componentsManifest: true,
  };
};

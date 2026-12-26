import type { PresetPropertyFn } from 'storybook/internal/types';

import type { experimental_devServer as devServer } from './dev-server.ts';

// Only the dev server needs the MCP server, so other commands skip loading it.
export const experimental_devServer: typeof devServer = async (...args) =>
  (await import('./dev-server.ts')).experimental_devServer(...args);

export const features: PresetPropertyFn<'features'> = async (existingFeatures) => {
  return {
    ...existingFeatures,
    componentsManifest: true,
  };
};

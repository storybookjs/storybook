import { fileURLToPath } from 'node:url';

import type { PresetProperty } from 'storybook/internal/types';

export { experimental_storyDocsProvider } from './docgen/story-docs-preset.ts';

// Html has no docgen of its own: the service serves the code of its stories, which can then be
// typed in.
export const isDocgenProviderEnabled = async () => true;

export const previewAnnotations: PresetProperty<'previewAnnotations'> = async (
  input = [],
  options
) => {
  const docsEnabled = Object.keys(await options.presets.apply('docs', {}, options)).length > 0;
  const result: string[] = [];

  return result
    .concat(input)
    .concat([fileURLToPath(import.meta.resolve('@storybook/html/entry-preview'))])
    .concat(
      docsEnabled ? [fileURLToPath(import.meta.resolve('@storybook/html/entry-preview-docs'))] : []
    );
};

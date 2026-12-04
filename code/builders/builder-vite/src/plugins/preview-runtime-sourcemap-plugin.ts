import { dirname } from 'pathe';
import type { Plugin } from 'vite';

import { previewRuntimePath } from '../utils/preview-runtime-path.ts';

const previewRuntimeDir = `${dirname(previewRuntimePath)}/`;

export function previewRuntimeSourcemapPlugin() {
  return {
    name: 'storybook:preview-runtime-sourcemap-plugin',
    apply: 'serve',
    transform(code, id) {
      if (!id.startsWith(previewRuntimeDir)) {
        return undefined;
      }
      // The runtime ships no source map, and an empty one keeps Vite from inlining a fallback map.
      return { code, map: { mappings: '' } };
    },
  } satisfies Plugin;
}

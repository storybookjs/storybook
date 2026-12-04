import { dirname, join } from 'pathe';
import type { Rollup } from 'vite';
import { describe, expect, it } from 'vitest';

import { previewRuntimePath } from '../utils/preview-runtime-path.ts';
import { previewRuntimeSourcemapPlugin } from './preview-runtime-sourcemap-plugin.ts';

const previewRuntimeDir = dirname(previewRuntimePath);

const transform = (code: string, id: string) =>
  previewRuntimeSourcemapPlugin().transform.call({} as Rollup.TransformPluginContext, code, id);

describe('previewRuntimeSourcemapPlugin', () => {
  it('gives the preview runtime entry an empty source map', () => {
    expect(transform('setup();', `${previewRuntimePath}?v=660ddb96`)).toEqual({
      code: 'setup();',
      map: { mappings: '' },
    });
  });

  it('gives a preview runtime chunk an empty source map', () => {
    expect(transform('export {};', join(previewRuntimeDir, '_chunks/runtime-epmGoFge.js'))).toEqual(
      { code: 'export {};', map: { mappings: '' } }
    );
  });

  it('leaves a sibling directory of the storybook package alone', () => {
    expect(
      transform('export {};', join(previewRuntimeDir, '../preview-api/index.js'))
    ).toBeUndefined();
  });

  it('leaves a project file alone', () => {
    expect(transform('export const Button = 1;', '/project/src/Button.tsx')).toBeUndefined();
  });
});

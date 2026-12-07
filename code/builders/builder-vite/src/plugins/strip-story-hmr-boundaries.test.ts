import type { Rollup } from 'vite';
import { describe, expect, it } from 'vitest';

import { stripStoryHMRBoundary } from './strip-story-hmr-boundaries.ts';

const transform = async (code: string, id: string) => {
  const plugin = await stripStoryHMRBoundary();
  return plugin.transform.handler.call({} as Rollup.TransformPluginContext, code, id);
};

describe('stripStoryHMRBoundary', () => {
  it('replaces the HMR accept call of a story file', async () => {
    const result = await transform(
      'export const Primary = {};\nimport.meta.hot.accept(() => {});',
      '/src/Button.stories.tsx'
    );

    expect(result?.code).toBe(
      'export const Primary = {};\n(function hmrBoundaryNoop(){})(() => {});'
    );
    expect(result?.map).toEqual(expect.any(String));
  });

  it('leaves a story file without an HMR accept call alone', async () => {
    expect(
      await transform('export const Primary = {};', '/src/Button.stories.tsx')
    ).toBeUndefined();
  });
});

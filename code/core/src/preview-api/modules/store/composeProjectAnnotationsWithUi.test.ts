import { describe, expect, it } from 'vitest';

import { getCoreAnnotations } from '../../../csf/core-annotations.ts';
import { definePreview } from '../../../csf/csf-factories.ts';
import { composeProjectAnnotationsWithUi } from './composeProjectAnnotationsWithUi.ts';
import { composeConfigs } from './csf/composeConfigs.ts';

const coreLoaderCount = composeConfigs(getCoreAnnotations()).loaders!.length;
const initialGlobalsOfTheUi = { measureEnabled: false, outline: false };

describe('composeProjectAnnotationsWithUi', () => {
  it('adds the core annotations and the annotations of the Storybook UI to a plain preview', () => {
    const composed = composeProjectAnnotationsWithUi({ initialGlobals: { a: 'b' } });

    expect(composed.initialGlobals).toEqual(
      expect.objectContaining({ a: 'b', ...initialGlobalsOfTheUi })
    );
    expect(composed.loaders).toHaveLength(coreLoaderCount);
  });

  it('adds only the annotations of the Storybook UI to a preview made with definePreview', () => {
    const preview = definePreview({ renderToCanvas: () => {} });

    const composed = composeProjectAnnotationsWithUi(preview.composed);

    expect(composed.initialGlobals).toEqual(expect.objectContaining(initialGlobalsOfTheUi));
    expect(composed.loaders).toEqual(preview.composed.loaders);
  });

  it('lets the project annotations override an initial global of the Storybook UI', () => {
    const composed = composeProjectAnnotationsWithUi({ initialGlobals: { outline: true } });

    expect(composed.initialGlobals).toEqual(expect.objectContaining({ outline: true }));
  });

  it('returns project annotations that it composed before unchanged', () => {
    const composed = composeProjectAnnotationsWithUi({ initialGlobals: { a: 'b' } });

    expect(composeProjectAnnotationsWithUi(composed)).toBe(composed);
  });
});

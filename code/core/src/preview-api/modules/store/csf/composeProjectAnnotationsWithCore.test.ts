import { describe, expect, it, vi } from 'vitest';

import { markAsComposedWithCoreAnnotations } from '../../../../csf/core-annotations-marker.ts';
import { composeProjectAnnotationsWithCore } from './composeProjectAnnotationsWithCore.ts';

describe('composeProjectAnnotationsWithCore', () => {
  it('prepends the core annotations that its caller supplies', () => {
    const coreLoader = async () => ({});
    const projectLoader = async () => ({});

    const composed = composeProjectAnnotationsWithCore([{ loaders: [projectLoader] }], () => [
      { loaders: [coreLoader] },
    ]);

    expect(composed.loaders).toEqual([coreLoader, projectLoader]);
  });

  it('does not ask for core annotations when the project annotations already contain them', () => {
    const getCoreAnnotations = vi.fn(() => []);
    const projectLoader = async () => ({});

    const composed = composeProjectAnnotationsWithCore(
      [markAsComposedWithCoreAnnotations({ loaders: [projectLoader] })],
      getCoreAnnotations
    );

    expect(composed.loaders).toEqual([projectLoader]);
    expect(getCoreAnnotations).not.toHaveBeenCalled();
  });
});

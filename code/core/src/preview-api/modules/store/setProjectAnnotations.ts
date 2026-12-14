import { getCoreAnnotations } from 'storybook/internal/csf';
import { ProjectAnnotationsAlreadyAppliedError } from 'storybook/internal/preview-errors';
import type {
  NamedOrDefaultProjectAnnotations,
  NormalizedProjectAnnotations,
  Renderer,
} from 'storybook/internal/types';

import { composeProjectAnnotationsWithCore } from './csf/composeProjectAnnotationsWithCore.ts';

declare global {
  // Set by @storybook/addon-vitest once its setup file has applied the project annotations.
  var __STORYBOOK_ADDON_VITEST_PROJECT_ANNOTATIONS_APPLIED__: boolean | undefined;
  var __STORYBOOK_SET_PROJECT_ANNOTATIONS_CALLED__: boolean | undefined;
}

export function setProjectAnnotations<TRenderer extends Renderer = Renderer>(
  projectAnnotations:
    | NamedOrDefaultProjectAnnotations<TRenderer>
    | NamedOrDefaultProjectAnnotations<TRenderer>[]
): NormalizedProjectAnnotations<TRenderer> {
  if (globalThis.__STORYBOOK_ADDON_VITEST_PROJECT_ANNOTATIONS_APPLIED__) {
    throw new ProjectAnnotationsAlreadyAppliedError();
  }
  globalThis.__STORYBOOK_SET_PROJECT_ANNOTATIONS_CALLED__ = true;

  const annotations = Array.isArray(projectAnnotations) ? projectAnnotations : [projectAnnotations];
  // Pass the raw annotation modules (which may use `default` and/or named exports, e.g. from
  // `import * as annotations from '.storybook/preview'`) straight through: `composeConfigs` unwraps
  // those, and `composeProjectAnnotationsWithCore` detects the CSF4 marker (set by `definePreview`,
  // which is what e.g. addon-vitest passes here) so core annotations are never applied twice.
  globalThis.globalProjectAnnotations = composeProjectAnnotationsWithCore<TRenderer>(
    [globalThis.defaultProjectAnnotations ?? {}, ...annotations],
    getCoreAnnotations
  );

  return globalThis.globalProjectAnnotations ?? {};
}

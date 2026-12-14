import { getCoreAnnotations, markAsComposedWithCoreAnnotations } from 'storybook/internal/csf';
import type {
  NormalizedProjectAnnotations,
  ProjectAnnotations,
  Renderer,
} from 'storybook/internal/types';

import highlightAnnotations from '../../../highlight/preview.ts';
import measureAnnotations from '../../../measure/preview.ts';
import outlineAnnotations from '../../../outline/preview.ts';
import docgenAnnotations from '../../../shared/open-service/services/docgen/preview.ts';
import storyDocsAnnotations from '../../../shared/open-service/services/story-docs/preview.ts';
import { composeConfigs } from './csf/composeConfigs.ts';
import { composeProjectAnnotationsWithCore } from './csf/composeProjectAnnotationsWithCore.ts';

const UI_ANNOTATIONS_COMPOSED = Symbol.for('storybook.internal.composedWithUiAnnotations');

// Composes project annotations with the core annotations and with the annotations that only the
// Storybook UI drives: its toolbar, its panels and its docs. A story that is composed outside the
// preview does not get the latter.
export function composeProjectAnnotationsWithUi<TRenderer extends Renderer = Renderer>(
  projectAnnotations: ProjectAnnotations<TRenderer>
): NormalizedProjectAnnotations<TRenderer> {
  if ((projectAnnotations as Record<symbol, unknown> | undefined)?.[UI_ANNOTATIONS_COMPOSED]) {
    return projectAnnotations as NormalizedProjectAnnotations<TRenderer>;
  }
  const composed = composeConfigs<TRenderer>([
    measureAnnotations(),
    highlightAnnotations(),
    outlineAnnotations(),
    docgenAnnotations(),
    storyDocsAnnotations(),
    composeProjectAnnotationsWithCore<TRenderer>([projectAnnotations], getCoreAnnotations),
  ]);
  Object.defineProperty(composed, UI_ANNOTATIONS_COMPOSED, { value: true });
  return markAsComposedWithCoreAnnotations(composed);
}

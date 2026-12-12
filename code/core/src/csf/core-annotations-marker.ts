// `Symbol.for`, so that duplicate instances of this module agree on the marker.
const CORE_ANNOTATIONS_COMPOSED = Symbol.for('storybook.internal.composedWithCoreAnnotations');

/**
 * Flag a project-annotations object as already containing the core annotations, such as the
 * `composed` result of `definePreview`, so that they are not composed into it a second time.
 */
export function markAsComposedWithCoreAnnotations<T extends object>(annotations: T): T {
  // Keep the marker non-enumerable so it is not copied by object spread or composed configs.
  Object.defineProperty(annotations, CORE_ANNOTATIONS_COMPOSED, {
    value: true,
    enumerable: false,
    configurable: true,
    writable: true,
  });
  return annotations;
}

/** Whether a project-annotations object already contains the core annotations. */
export function hasCoreAnnotations(annotations: unknown): boolean {
  return (
    annotations != null &&
    typeof annotations === 'object' &&
    (annotations as Record<symbol, unknown>)[CORE_ANNOTATIONS_COMPOSED] === true
  );
}

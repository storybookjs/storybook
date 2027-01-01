import type { ArgTypes, Args, SBEnumType, StoryId, StrictArgTypes } from 'storybook/internal/types';

import { mapValues } from 'es-toolkit/object';

import { inferArgTypes } from './inferArgTypes.ts';
import { combineParameters } from './parameters.ts';

/**
 * Layers server-docgen argTypes underneath story/meta annotations, runs type inference from
 * `initialArgs`, and derives `options` from enum `type.value` when no explicit `options` override
 * was provided.
 *
 * Shared between `mergeServiceArgTypes` (which adds `inferControls` for the Controls/ArgTypes UI)
 * and `ArgsStore` validation (which needs enum `options` without `inferControls`'s include/exclude
 * filtering).
 */
export function mergeDocgenArgTypes({
  docgenArgTypes,
  customArgTypes,
  storyId,
  initialArgs,
}: {
  docgenArgTypes?: ArgTypes;
  customArgTypes?: ArgTypes;
  storyId: StoryId;
  initialArgs?: Args;
}): StrictArgTypes {
  const merged = combineParameters(docgenArgTypes ?? {}, customArgTypes ?? {}) as StrictArgTypes;

  const withInferredTypes = inferArgTypes({
    id: storyId,
    argTypes: merged,
    initialArgs: initialArgs ?? {},
  });

  return mapValues(withInferredTypes, (argType) => {
    if (argType?.options === undefined && argType?.type?.name === 'enum') {
      const { value } = argType.type as SBEnumType;
      if (Array.isArray(value)) {
        return { ...argType, options: value };
      }
    }
    return argType;
  });
}

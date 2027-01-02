// Utilities for handling parameters
import type { ArgTypes, Parameters } from 'storybook/internal/types';

import { isPlainObject } from 'es-toolkit/predicate';

/**
 * Safely combine parameters recursively. Only copy objects when needed. Algorithm = always
 * overwrite the existing value UNLESS both values are plain objects. In this case flag the key as
 * "special" and handle it with a heuristic.
 */
export const combineParameters = (...parameterSets: (Parameters | undefined)[]) => {
  const mergeKeys: Record<string, boolean> = {};
  const definedParametersSets = parameterSets.filter(Boolean) as Parameters[];
  const combined = definedParametersSets.reduce((acc, parameters) => {
    Object.entries(parameters).forEach(([key, value]) => {
      const existing = acc[key];
      if (Array.isArray(value) || typeof existing === 'undefined') {
        acc[key] = value;
      } else if (isPlainObject(value) && isPlainObject(existing)) {
        // do nothing, we'll handle this later
        mergeKeys[key] = true;
      } else if (typeof value !== 'undefined') {
        acc[key] = value;
      }
    });
    return acc;
  }, {} as Parameters);

  Object.keys(mergeKeys).forEach((key) => {
    const mergeValues = definedParametersSets
      .filter(Boolean)
      .map((p) => p[key])
      .filter((value) => typeof value !== 'undefined');
    if (mergeValues.every((value) => isPlainObject(value))) {
      combined[key] = combineParameters(...mergeValues);
    } else {
      combined[key] = mergeValues[mergeValues.length - 1];
    }
  });

  return combined;
};

// A condition is a single predicate. Merging tests like "exists" and "eq" makes it invalid.
export const combineArgTypes = (...sets: (Partial<ArgTypes> | undefined)[]): ArgTypes => {
  const combined = combineParameters(...sets) as ArgTypes;
  for (const [key, argType] of Object.entries(combined)) {
    if (argType?.if) {
      const condition = sets.findLast((set) => set?.[key]?.if)?.[key]?.if;
      if (condition !== argType.if) {
        combined[key] = { ...argType, if: condition };
      }
    }
  }
  return combined;
};

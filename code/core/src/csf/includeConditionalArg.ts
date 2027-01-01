/* @ts-expect-error (has no typings) */
import { isEqual } from '@ngard/tiny-isequal';

import type { Args, Conditional, Globals, InputType } from './story.ts';

const count = (vals: any[]) => vals.map((v) => typeof v !== 'undefined').filter(Boolean).length;

export const testValue = (cond: Omit<Conditional, 'arg' | 'global'>, value: any) => {
  const { exists, eq, neq, truthy } = cond as any;
  if (count([exists, eq, neq, truthy]) > 1) {
    throw new Error(`Invalid conditional test ${JSON.stringify({ exists, eq, neq })}`);
  }
  if (typeof eq !== 'undefined') {
    return isEqual(value, eq);
  }
  if (typeof neq !== 'undefined') {
    return !isEqual(value, neq);
  }
  if (typeof exists !== 'undefined') {
    const valueExists = typeof value !== 'undefined';
    return exists ? valueExists : !valueExists;
  }
  const shouldBeTruthy = typeof truthy === 'undefined' ? true : truthy;
  return shouldBeTruthy ? !!value : !value;
};

const testCondition = (condition: Conditional, args: Args, globals: Globals) => {
  const { arg, global } = condition as any;
  if (count([arg, global]) !== 1) {
    throw new Error(`Invalid conditional value ${JSON.stringify({ arg, global })}`);
  }

  const value = arg ? args[arg] : globals[global];

  return testValue(condition, value);
};

/**
 * Helper function to include/exclude an arg based on the value of other other args aka "conditional
 * args". When `if` is an array, every condition in it must pass.
 */
export const includeConditionalArg = (argType: InputType, args: Args, globals: Globals) => {
  if (!argType.if) {
    return true;
  }

  // Test every condition before combining, so an invalid one throws even when an earlier one fails.
  return [argType.if]
    .flat()
    .map((condition) => testCondition(condition, args, globals))
    .every(Boolean);
};

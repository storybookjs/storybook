import { once } from 'storybook/internal/client-logger';
import type {
  ArgTypes,
  Args,
  InputType,
  Renderer,
  SBType,
  StoryContext,
} from 'storybook/internal/types';

import { isEqual as deepEqual, isPlainObject } from 'es-toolkit/predicate';
import { dedent } from 'ts-dedent';

const INCOMPATIBLE = Symbol('incompatible');
const map = (arg: unknown, argType: InputType): any => {
  const type = argType.type as SBType;

  if (arg === undefined || arg === null || !type) {
    return arg;
  }
  if (argType.mapping) {
    return arg;
  }
  switch (type.name) {
    case 'string':
      return String(arg);
    case 'enum':
      return arg;
    case 'number':
      return Number(arg);
    case 'boolean':
      return String(arg) === 'true';
    case 'array':
      if (!type.value || !Array.isArray(arg)) {
        return INCOMPATIBLE;
      }
      return arg.reduce((acc, item, index) => {
        const mapped = map(item, { type: type.value });

        if (mapped !== INCOMPATIBLE) {
          acc[index] = mapped;
        } else if (argType.options) {
          // An empty item would mean "unchanged", so let `validateOptions` decide about this one
          acc[index] = item;
        }
        return acc;
      }, new Array(arg.length));
    case 'object':
      if (typeof arg === 'string' || typeof arg === 'number') {
        return arg;
      }

      if (!type.value || typeof arg !== 'object') {
        return INCOMPATIBLE;
      }
      return Object.entries(arg).reduce((acc, [key, val]) => {
        const mapped = map(val, { type: type.value[key] });
        return mapped === INCOMPATIBLE ? acc : Object.assign(acc, { [key]: mapped });
      }, {} as Args);
    case 'other': {
      const isPrimitiveArg =
        typeof arg === 'string' || typeof arg === 'number' || typeof arg === 'boolean';

      // Keep primitive args for any `other` SBType. ReactNode primitives need this, and so do
      // primitives whose type is extracted as `other` (e.g. TS/Vue string-union selects), which
      // would otherwise be dropped from the URL and lost on reload / "open in new tab" (#29076).
      // Non-primitive `other` values stay incompatible; option validity is enforced by validateOptions.
      if (isPrimitiveArg) {
        return arg;
      }

      return INCOMPATIBLE;
    }
    default:
      return INCOMPATIBLE;
  }
};

export const mapArgsToTypes = (args: Args, argTypes: ArgTypes): Args => {
  return Object.entries(args).reduce((acc, [key, value]) => {
    if (!argTypes[key]) {
      return acc;
    }
    const mapped = map(value, argTypes[key]);
    return mapped === INCOMPATIBLE ? acc : Object.assign(acc, { [key]: mapped });
  }, {});
};

export const combineArgs = (value: any, update: any): Args => {
  if (Array.isArray(update)) {
    const initial = Array.isArray(value) ? value : [];
    return update
      .reduce(
        (acc, upd, index) => {
          acc[index] = combineArgs(initial[index], update[index]);
          return acc;
        },
        [...initial]
      )
      .filter((v: any) => v !== undefined);
  }

  if (!isPlainObject(value) || !isPlainObject(update)) {
    return update;
  }
  return Object.keys({ ...value, ...update }).reduce((acc, key) => {
    if (key in update) {
      const combined = combineArgs(value[key], update[key]);

      if (combined !== undefined) {
        acc[key] = combined;
      }
    } else {
      acc[key] = value[key];
    }
    return acc;
  }, {} as any);
};

export const validateOptions = (args: Args, argTypes: ArgTypes): Args => {
  return Object.entries(argTypes).reduce((acc, [key, { options }]) => {
    // Don't set args that are not defined in `args` (they can be undefined in there)
    // see https://github.com/storybookjs/storybook/issues/15630 and
    //   https://github.com/storybookjs/storybook/issues/17063
    function allowArg() {
      if (key in args) {
        acc[key] = args[key];
      }
      return acc;
    }

    if (!options) {
      return allowArg();
    }

    if (!Array.isArray(options)) {
      once.error(dedent`
        Invalid argType: '${key}.options' should be an array.

        More info: https://storybook.js.org/docs/api/arg-types?ref=error
      `);
      return allowArg();
    }

    if (options.some((opt) => opt && ['object', 'function'].includes(typeof opt))) {
      once.error(dedent`
        Invalid argType: '${key}.options' should only contain primitives. Use a 'mapping' for complex values.

        More info: https://storybook.js.org/docs/writing-stories/args?ref=error#mapping-to-complex-arg-values
      `);
      return allowArg();
    }

    const isArray = Array.isArray(args[key]);
    // Array changes are sparse: an empty item is unchanged, and an `undefined` item is removed
    const invalidIndex =
      isArray && args[key].findIndex((val: any) => val !== undefined && !options.includes(val));
    const isValidArray = isArray && invalidIndex === -1;

    if (args[key] === undefined || options.includes(args[key]) || isValidArray) {
      return allowArg();
    }

    const field = isArray ? `${key}[${invalidIndex}]` : key;
    const supportedOptions = options
      .map((opt: any) => (typeof opt === 'string' ? `'${opt}'` : String(opt)))
      .join(', ');
    once.warn(`Received illegal value for '${field}'. Supported options: ${supportedOptions}`);

    return acc;
  }, {} as Args);
};

// TODO -- copied from router, needs to be in a shared location
export const DEEPLY_EQUAL = Symbol('Deeply equal');
export const deepDiff = (value: any, update: any): any => {
  if (typeof value !== typeof update) {
    return update;
  }

  if (deepEqual(value, update)) {
    return DEEPLY_EQUAL;
  }
  if (Array.isArray(value) && Array.isArray(update)) {
    const res = update.reduce((acc, upd, index) => {
      const diff = deepDiff(value[index], upd);

      if (diff !== DEEPLY_EQUAL) {
        acc[index] = diff;
      }
      return acc;
    }, new Array(update.length));

    if (update.length >= value.length) {
      return res;
    }
    return res.concat(new Array(value.length - update.length).fill(undefined));
  }
  if (isPlainObject(value) && isPlainObject(update)) {
    return Object.keys({ ...value, ...update }).reduce((acc, key) => {
      const diff = deepDiff(value?.[key], update?.[key]);
      return diff === DEEPLY_EQUAL ? acc : Object.assign(acc, { [key]: diff });
    }, {});
  }
  return update;
};

export const UNTARGETED = 'UNTARGETED';
export function groupArgsByTarget<TArgs extends Args = Args>({
  args,
  argTypes,
}: Pick<StoryContext<Renderer, TArgs>, 'args' | 'argTypes'>) {
  const groupedArgs: Record<string, Partial<TArgs>> = {};
  (Object.entries(args) as [keyof TArgs, any][]).forEach(([name, value]) => {
    const { target = UNTARGETED } = (argTypes[name] || {}) as { target?: string };

    groupedArgs[target] = groupedArgs[target] || {};
    groupedArgs[target][name] = value;
  });
  return groupedArgs;
}

export function noTargetArgs<TArgs extends Args = Args>(
  context: Pick<StoryContext<Renderer, TArgs>, 'args' | 'argTypes'>
) {
  return groupArgsByTarget(context)[UNTARGETED];
}

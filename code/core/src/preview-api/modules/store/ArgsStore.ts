import type { ArgTypes, PreparedStory } from 'storybook/internal/types';
import type { Args, StoryId } from 'storybook/internal/types';

import { DEEPLY_EQUAL, combineArgs, deepDiff, mapArgsToTypes, validateOptions } from './args.ts';
import { inferArgTypes } from './inferArgTypes.ts';

function deleteUndefined(obj: Record<string, any>) {
  Object.keys(obj).forEach((key) => obj[key] === undefined && delete obj[key]);
  return obj;
}

/**
 * `parseArgsParam` parses URL args with `picoquery` JS nesting (`allowDots`), which splits keys
 * like `user.name` into `{ user: { name } }`. Re-flatten any dotted key declared in `argTypes`
 * so `mapArgsToTypes` matches it without breaking genuinely nested object args.
 */
function resolveDottedPersistedArgs(persisted: Args, argTypes: ArgTypes): Args {
  const dottedKeys = Object.keys(argTypes).filter((key) => key.includes('.'));
  if (dottedKeys.length === 0) {
    return persisted;
  }

  const resolved: Args = { ...persisted };

  for (const dottedKey of dottedKeys) {
    if (dottedKey in resolved) {
      continue;
    }

    const parts = dottedKey.split('.');
    let current: unknown = resolved;
    let found = true;

    for (const part of parts) {
      if (
        current === null ||
        typeof current !== 'object' ||
        Array.isArray(current) ||
        !(part in current)
      ) {
        found = false;
        break;
      }
      current = (current as Record<string, unknown>)[part];
    }

    if (found) {
      resolved[dottedKey] = current;
    }
  }

  return resolved;
}

/**
 * Both validation passes below drop args they have no `argType` for, so every arg needs one.
 *
 * `prepareStory` skips the inference pass under server docgen to keep `argTypes` annotation-only
 * for `mergeServiceArgTypes`, which leaves plain `args` without a type. Inferring here restores the
 * types those passes need without putting them back on the story.
 */
const argTypesForValidation = (story: PreparedStory<any>): ArgTypes =>
  globalThis.FEATURES?.docgenServer
    ? inferArgTypes({
        id: story.id,
        argTypes: story.argTypes,
        initialArgs: story.initialArgs,
      })
    : story.argTypes;

export class ArgsStore {
  initialArgsByStoryId: Record<StoryId, Args> = {};

  argsByStoryId: Record<StoryId, Args> = {};

  get(storyId: StoryId): Args {
    if (!(storyId in this.argsByStoryId)) {
      throw new Error(`No args known for ${storyId} -- has it been rendered yet?`);
    }

    return this.argsByStoryId[storyId];
  }

  setInitial(story: PreparedStory<any>) {
    if (!this.initialArgsByStoryId[story.id]) {
      this.initialArgsByStoryId[story.id] = story.initialArgs;
      this.argsByStoryId[story.id] = story.initialArgs;
    } else if (this.initialArgsByStoryId[story.id] !== story.initialArgs) {
      // When we get a new version of a story (with new initialArgs), we re-apply the same diff
      // that we had previously applied to the old version of the story
      const delta = deepDiff(this.initialArgsByStoryId[story.id], this.argsByStoryId[story.id]);
      this.initialArgsByStoryId[story.id] = story.initialArgs;
      this.argsByStoryId[story.id] = story.initialArgs;
      if (delta !== DEEPLY_EQUAL) {
        this.updateFromDelta(story, delta);
      }
    }
  }

  updateFromDelta(story: PreparedStory<any>, delta: Args) {
    // Use the argType to ensure we setting a type with defined options to something outside of that
    const validatedDelta = validateOptions(delta, argTypesForValidation(story));

    // NOTE: we use `combineArgs` here rather than `combineParameters` because changes to arg
    // array values are persisted in the URL as sparse arrays, and we have to take that into
    // account when overriding the initialArgs (e.g. we patch [,'changed'] over ['initial', 'val'])
    this.argsByStoryId[story.id] = combineArgs(this.argsByStoryId[story.id], validatedDelta);
  }

  updateFromPersisted(story: PreparedStory<any>, persisted: Args) {
    // Use the argType to ensure we aren't persisting the wrong type of value to the type.
    // For instance you could try and set a string-valued arg to a number by changing the URL
    const argTypes = argTypesForValidation(story);
    const resolvedPersisted = resolveDottedPersistedArgs(persisted, argTypes);
    const mappedPersisted = mapArgsToTypes(resolvedPersisted, argTypes);

    return this.updateFromDelta(story, mappedPersisted);
  }

  update(storyId: StoryId, argsUpdate: Partial<Args>) {
    if (!(storyId in this.argsByStoryId)) {
      throw new Error(`No args known for ${storyId} -- has it been rendered yet?`);
    }

    this.argsByStoryId[storyId] = deleteUndefined({
      ...this.argsByStoryId[storyId],
      ...argsUpdate,
    });
  }
}

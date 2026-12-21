import type { ArgTypes, PreparedStory } from 'storybook/internal/types';
import type { Args, StoryId } from 'storybook/internal/types';

import { DEEPLY_EQUAL, combineArgs, deepDiff, mapArgsToTypes, validateOptions } from './args.ts';
import { inferArgTypes } from './inferArgTypes.ts';
import { combineParameters } from './parameters.ts';

function deleteUndefined(obj: Record<string, any>) {
  Object.keys(obj).forEach((key) => obj[key] === undefined && delete obj[key]);
  return obj;
}

/**
 * Both validation passes below drop args they have no `argType` for, so every arg needs one.
 *
 * `prepareStory` skips the inference pass under server docgen to keep `argTypes` annotation-only
 * for `mergeServiceArgTypes`, which leaves plain `args` and component-only props without a type.
 * Layering any server-docgen `argTypes` underneath `story.argTypes` and inferring here restores
 * the types those passes need without putting them back on the story.
 */
const argTypesForValidation = (story: PreparedStory<any>, docgenArgTypes?: ArgTypes): ArgTypes =>
  globalThis.FEATURES?.docgenServer
    ? inferArgTypes({
        id: story.id,
        argTypes: docgenArgTypes
          ? combineParameters(docgenArgTypes, story.argTypes)
          : story.argTypes,
        initialArgs: story.initialArgs,
      })
    : story.argTypes;

export class ArgsStore {
  initialArgsByStoryId: Record<StoryId, Args> = {};

  argsByStoryId: Record<StoryId, Args> = {};

  private docgenArgTypesByStoryId: Record<StoryId, ArgTypes> = {};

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

  updateFromDelta(story: PreparedStory<any>, delta: Args, docgenArgTypes?: ArgTypes) {
    const resolvedDocgenArgTypes = docgenArgTypes ?? this.docgenArgTypesByStoryId[story.id];
    // Use the argType to ensure we setting a type with defined options to something outside of that
    const validatedDelta = validateOptions(
      delta,
      argTypesForValidation(story, resolvedDocgenArgTypes)
    );

    // NOTE: we use `combineArgs` here rather than `combineParameters` because changes to arg
    // array values are persisted in the URL as sparse arrays, and we have to take that into
    // account when overriding the initialArgs (e.g. we patch [,'changed'] over ['initial', 'val'])
    this.argsByStoryId[story.id] = combineArgs(this.argsByStoryId[story.id], validatedDelta);
  }

  updateFromPersisted(story: PreparedStory<any>, persisted: Args, docgenArgTypes?: ArgTypes) {
    if (docgenArgTypes) {
      this.docgenArgTypesByStoryId[story.id] = docgenArgTypes;
    }
    const resolvedDocgenArgTypes = docgenArgTypes ?? this.docgenArgTypesByStoryId[story.id];
    // Use the argType to ensure we aren't persisting the wrong type of value to the type.
    // For instance you could try and set a string-valued arg to a number by changing the URL
    const mappedPersisted = mapArgsToTypes(
      persisted,
      argTypesForValidation(story, resolvedDocgenArgTypes)
    );

    return this.updateFromDelta(story, mappedPersisted, resolvedDocgenArgTypes);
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

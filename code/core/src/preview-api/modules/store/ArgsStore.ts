import type { ArgTypes, PreparedStory, SBType, StrictArgTypes } from 'storybook/internal/types';
import type { Args, StoryId } from 'storybook/internal/types';

import { mapValues, omit } from 'es-toolkit/object';

import { getService } from '../../../shared/open-service/preview.ts';
import { DEEPLY_EQUAL, combineArgs, deepDiff, mapArgsToTypes, validateOptions } from './args.ts';
import { mergeDocgenArgTypes } from './mergeDocgenArgTypes.ts';

function deleteUndefined(obj: Record<string, any>) {
  Object.keys(obj).forEach((key) => obj[key] === undefined && delete obj[key]);
  return obj;
}

const getDocgenArgTypes = (story: PreparedStory<any>): StrictArgTypes | undefined => {
  if (!story.componentId) {
    return undefined;
  }

  try {
    return getService('core/docgen', { internal: true }).queries.docgen.get({
      id: story.componentId,
    })?.argTypes;
  } catch {
    return undefined;
  }
};

const describesValue = (type?: SBType): boolean => {
  switch (type?.name) {
    case 'array':
      return describesValue(type.value);
    case 'object':
      return (
        !!type.value &&
        Object.keys(type.value).length > 0 &&
        Object.values(type.value).every(describesValue)
      );
    case 'string':
    case 'number':
    case 'boolean':
    case 'enum':
    case 'function':
    case 'symbol':
      return true;
    default:
      return false;
  }
};

// A docgen type that only names an interface or a union must not replace what the story says about
// an arg. Props the story does not mention keep that type, so `mapArgsToTypes` still rejects
// structured URL values for them.
const withoutVagueTypes = (
  story: PreparedStory<any>,
  docgenArgTypes?: StrictArgTypes
): ArgTypes | undefined => {
  if (!docgenArgTypes) {
    return undefined;
  }

  const storyArgTypes = story.argTypes ?? {};
  const storyInitialArgs = story.initialArgs ?? {};

  return mapValues(docgenArgTypes, (argType, name) => {
    const isKnownToStory =
      Object.hasOwn(storyArgTypes, name) || Object.hasOwn(storyInitialArgs, name);
    // `inferArgTypes` would type a Date as an empty object.
    const isUntypedDate = storyInitialArgs[name] instanceof Date && !storyArgTypes[name]?.type;
    return isKnownToStory && !isUntypedDate && !describesValue(argType.type)
      ? omit(argType, ['type'])
      : argType;
  });
};

/**
 * Both validation passes below drop args they have no `argType` for, so every arg needs one.
 *
 * `prepareStory` skips the inference pass under server docgen to keep `argTypes` annotation-only
 * for `mergeServiceArgTypes`, which leaves plain `args` and component-only props without a type.
 * Reading the live `core/docgen` service state and normalizing via `mergeDocgenArgTypes` restores
 * the types and enum `options` those passes need without putting them back on the story.
 */
export const argTypesForValidation = (story: PreparedStory<any>): ArgTypes =>
  globalThis.FEATURES?.docgenServer
    ? mergeDocgenArgTypes({
        docgenArgTypes: withoutVagueTypes(story, getDocgenArgTypes(story)),
        customArgTypes: story.argTypes,
        storyId: story.id,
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
    const mappedPersisted = mapArgsToTypes(persisted, argTypesForValidation(story));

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

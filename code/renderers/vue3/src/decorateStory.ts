import type { DecoratorFunction, LegacyStoryFn, StoryContext } from 'storybook/internal/types';

import { sanitizeStoryContextUpdate } from 'storybook/preview-api';
import type { Component, ComponentOptions, ConcreteComponent } from 'vue';
import { h } from 'vue';

import type { VueRenderer } from './types.ts';

/*
  This normalizes a functional component into a render method in ComponentOptions.

  The concept is taken from Vue 3's `defineComponent` but changed from creating a `setup`
  method on the ComponentOptions so end-users don't need to specify a "thunk" as a decorator.
 */

function normalizeFunctionalComponent(options: ConcreteComponent): ComponentOptions {
  return typeof options === 'function' ? { render: options, name: options.name } : options;
}

const preparedFrom = new WeakMap<object, { story: ComponentOptions; innerStory?: object }>();

// From the outermost decorator to the story itself.
export function getTemplates(preparedStory: unknown): unknown[] {
  const source = preparedFrom.get(preparedStory as object);
  return source ? [source.story.template, ...getTemplates(source.innerStory)] : [];
}

function prepare(
  rawStory: VueRenderer['storyResult'],
  decoratedStory?: VueRenderer['storyResult']
): Component | null {
  const story = rawStory as ComponentOptions;
  if (story === null) {
    return null;
  }

  if (typeof story === 'function') {
    return story;
  } // we don't need to wrap a functional component nor to convert it to a component options // we don't need to wrap a functional component nor to convert it to a component options
  if (decoratedStory) {
    const innerStory = () => h(decoratedStory);
    const prepared = {
      // Normalize so we can always spread an object
      ...normalizeFunctionalComponent(story),
      components: { ...(story.components || {}), story: innerStory },
    };
    preparedFrom.set(prepared, { story, innerStory: decoratedStory });
    return prepared;
  }

  const prepared = {
    render() {
      return h(story);
    },
  };
  preparedFrom.set(prepared, { story });
  return prepared;
}

export function decorateStory(
  storyFn: LegacyStoryFn<VueRenderer>,
  decorators: DecoratorFunction<VueRenderer>[]
): LegacyStoryFn<VueRenderer> {
  return decorators.reduce(
    (decorated: LegacyStoryFn<VueRenderer>, decorator) => (context: StoryContext<VueRenderer>) => {
      let story: VueRenderer['storyResult'] | undefined;

      const decoratedStory: VueRenderer['storyResult'] = decorator((update) => {
        const sanitizedUpdate = sanitizeStoryContextUpdate(update);
        if (update) {
          sanitizedUpdate.args = Object.assign(context.args, sanitizedUpdate.args);
        }
        story = decorated({ ...context, ...sanitizedUpdate });
        return story;
      }, context);

      if (!story) {
        story = decorated(context);
      }

      if (decoratedStory === story) {
        return story;
      }

      return prepare(decoratedStory, story) as VueRenderer['storyResult'];
    },
    (context) => prepare(storyFn(context)) as LegacyStoryFn<VueRenderer>
  );
}

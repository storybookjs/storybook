import * as v from 'valibot';

import { defineService } from 'storybook/open-service';
import { componentIdToStaticName } from '../../static-names.ts';
import type { ServiceInstanceOf } from '../../types.ts';
import { getOwn } from '../../plain-object.ts';
import { readComponent } from '../component-state-key.ts';
import { argTypesSchema } from '../docgen/definition.ts';
import type { StoryComponent } from '../docgen/types.ts';

// The components the story files of one component id can name in their code: for each name the code
// can write, the key of the component, which the `storyComponent` query takes.
export interface StoryComponentsPayload {
  id: string;
  components: Record<string, string>;
}

type StoryComponentsServiceState = {
  // By component id.
  components: Record<string, StoryComponentsPayload>;
  // The docgen of each component that a loaded component id names, once, by its key.
  docs: Record<string, StoryComponent>;
};

const inputSchema = v.object({ id: v.string() });

// Annotated so the service's declaration carries the named type instead of the expanded schema.
const payloadSchema: v.GenericSchema<StoryComponentsPayload> = v.object({
  id: v.string(),
  components: v.record(v.string(), v.string()),
});

const storyComponentSchema: v.GenericSchema<StoryComponent> = v.object({
  description: v.optional(v.string()),
  argTypes: argTypesSchema,
});

const namesStaticPath = (id: string) => `${componentIdToStaticName(id)}.json`;
const docStaticPath = (key: string) => `components/${componentIdToStaticName(key)}.json`;

// `core/docgen` documents the component a story file is about. This service documents every
// component the file can name in its code, for an editor of that code: the tags it offers and the
// props of the element the caret is in. Story files name the same components over and over, so a
// component's docgen is stored once and the answer for a story file only refers to it.
export const storyComponentsServiceDef = defineService({
  id: 'core/story-components',
  internal: true,
  description: 'The props of every component a story file can name in its code, each stored once.',
  initialState: { components: {}, docs: {} } as StoryComponentsServiceState,
  queries: {
    storyComponents: {
      description:
        'Returns the names that the story files of one component id can give a component in their code, each with the key of that component, or undefined when not loaded.',
      input: inputSchema,
      output: v.optional(payloadSchema),
      handler: ({ id }, ctx) => readComponent(ctx.self.state.components, id),
      load: async (input, ctx) => {
        await ctx.self.commands.extractStoryComponents(input);
      },
      staticPath: ({ id }) => namesStaticPath(id),
      staticFiles: ({ components, docs }, { id }) => ({
        [namesStaticPath(id)]: { components },
        ...Object.fromEntries(
          Object.entries(docs).map(([key, doc]) => [docStaticPath(key), { docs: { [key]: doc } }])
        ),
      }),
    },
    storyComponent: {
      description:
        'Returns the description and props of the component with a key that `storyComponents` gave, or undefined when no loaded component id names it. Loading `storyComponents` loads its components on a dev server; a static build fetches each when this query is loaded.',
      input: v.object({ key: v.string() }),
      output: v.optional(storyComponentSchema),
      handler: ({ key }, ctx) => getOwn(ctx.self.state.docs, key),
      staticPath: ({ key }) => docStaticPath(key),
    },
    loadedStoryComponents: {
      description: 'Returns the story components of every component id loaded so far.',
      input: v.void(),
      output: v.record(v.string(), payloadSchema),
      handler: (_input, ctx) => ctx.self.state.components,
    },
  },
  commands: {
    extractStoryComponents: {
      description:
        'Runs the docgen providers on the story files of a component id, writes the components those files can name into state, and returns their names (or undefined when no provider names any).',
      input: inputSchema,
      output: v.optional(payloadSchema),
    },
  },
});

export type StoryComponentsService = ServiceInstanceOf<typeof storyComponentsServiceDef>;

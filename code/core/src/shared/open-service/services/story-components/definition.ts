import * as v from 'valibot';

import { defineService } from 'storybook/open-service';
import { componentIdToStaticName } from '../../static-names.ts';
import type { ServiceInstanceOf } from '../../types.ts';
import { readComponent } from '../component-state-key.ts';
import { argTypesSchema } from '../docgen/definition.ts';
import type { StoryComponent } from '../docgen/types.ts';

// The components the story files of one component id can name in their code, by that name.
export interface StoryComponentsPayload {
  id: string;
  components: Record<string, StoryComponent>;
}

type StoryComponentsServiceState = {
  // By component id.
  components: Record<string, StoryComponentsPayload>;
};

const inputSchema = v.object({ id: v.string() });

// Annotated so the service's declaration carries the named type instead of the expanded schema.
const payloadSchema: v.GenericSchema<StoryComponentsPayload> = v.object({
  id: v.string(),
  components: v.record(
    v.string(),
    v.object({
      description: v.optional(v.string()),
      argTypes: argTypesSchema,
    })
  ),
});

// `core/docgen` documents the component a story file is about. This service documents every
// component the file can name in its code, for an editor of that code: the tags it offers and the
// props of the element the caret is in.
export const storyComponentsServiceDef = defineService({
  id: 'core/story-components',
  internal: true,
  description:
    'The props of every component a story file can name in its code, keyed by component id.',
  initialState: { components: {} } as StoryComponentsServiceState,
  queries: {
    storyComponents: {
      description:
        'Returns the components that the story files of one component id can name in their code, each with its props, or undefined when not loaded.',
      input: inputSchema,
      output: v.optional(payloadSchema),
      handler: ({ id }, ctx) => readComponent(ctx.self.state.components, id),
      load: async (input, ctx) => {
        await ctx.self.commands.extractStoryComponents(input);
      },
      staticPath: ({ id }) => `${componentIdToStaticName(id)}.json`,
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
        'Runs the docgen providers on the story files of a component id, writes the components those files can name into state, and returns them (or undefined when no provider names any).',
      input: inputSchema,
      output: v.optional(payloadSchema),
    },
  },
});

export type StoryComponentsService = ServiceInstanceOf<typeof storyComponentsServiceDef>;

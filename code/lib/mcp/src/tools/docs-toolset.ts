import { ValibotJsonSchemaAdapter } from '@tmcp/adapter-valibot';
import type { GenericSchema } from 'valibot';

import type { StorybookContext } from '../types.ts';
import {
  documentationHandlers,
  isComposition,
  toolMetadata,
  type DocsMethod,
} from './docs-runtime.ts';

type ObjectJsonSchema = { type: 'object'; [keyword: string]: unknown };

export type DocsTool = {
  name: string;
  title: string;
  description: string;
  inputSchema: ObjectJsonSchema;
  outputSchema?: ObjectJsonSchema;
  handler: (
    input: unknown,
    context: StorybookContext
  ) => Promise<{
    content: { type: 'text'; text: string }[];
    structuredContent?: Record<string, unknown>;
    isError?: true;
  }>;
};

async function toObjectJsonSchema(
  adapter: ValibotJsonSchemaAdapter,
  schema: GenericSchema
): Promise<ObjectJsonSchema> {
  const jsonSchema = await adapter.toJsonSchema(schema);
  if (jsonSchema.type !== 'object') {
    throw new TypeError('MCP tool schemas must describe an object.');
  }
  return { ...jsonSchema, type: 'object' };
}

/** Create reusable MCP documentation tools for standalone or composed Storybooks. */
export async function createDocsToolset({
  multiSource = false,
}: { multiSource?: boolean } = {}): Promise<{
  tools: DocsTool[];
}> {
  const adapter = new ValibotJsonSchemaAdapter();
  const methods: DocsMethod[] = ['list', 'showStory', 'show'];

  const tools = await Promise.all(
    methods.map(async (method): Promise<DocsTool> => {
      const { schema, outputSchema, ...metadata } = toolMetadata(method, multiSource);

      return {
        ...metadata,
        inputSchema: await toObjectJsonSchema(adapter, schema),
        ...(outputSchema ? { outputSchema: await toObjectJsonSchema(adapter, outputSchema) } : {}),
        async handler(input, context) {
          if (isComposition(context.sources) !== multiSource) {
            return {
              content: [
                {
                  type: 'text',
                  text: `Tool ${metadata.name} requires a ${multiSource ? 'composed' : 'standalone'} Storybook context.`,
                },
              ],
              isError: true,
            };
          }

          const parsed = await schema['~standard'].validate(input === undefined ? {} : input);
          if (parsed.issues) {
            return {
              content: [
                {
                  type: 'text',
                  text: `Invalid arguments for tool ${metadata.name}: ${parsed.issues.map(({ message }) => message).join('; ')}`,
                },
              ],
              isError: true,
            };
          }
          return documentationHandlers[method](parsed.value, context);
        },
      };
    })
  );

  return { tools };
}

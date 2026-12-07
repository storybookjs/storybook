import { ValibotJsonSchemaAdapter } from '@tmcp/adapter-valibot';
import type { GenericSchema } from 'valibot';

import {
  createCompositionDocsSources,
  createDocsToolset as createCoreDocsToolset,
  createProviderDocsAccess,
  emptyManifests,
  selectReportedManifests,
  ManifestGetError,
  RequiresOwnMcpError,
  resolveToolsetDescription,
  toMcpToolName,
  type DocsListOutput,
  type DocsShowOutput,
  type DocsSource,
  type DocsToolset,
  type Source,
  type ToolsetCtx,
  type ToolsetOutcome,
} from 'storybook/internal/toolsets-docs';

import type { StorybookContext } from '../types.ts';
import { errorToMCPContent } from '../utils/error-to-mcp-content.ts';
import { toSourceManifests } from '../utils/multi-source-manifests.ts';

export const LIST_TOOL_NAME = toMcpToolName('docs.list');
export const GET_TOOL_NAME = toMcpToolName('docs.show');
export const GET_STORY_TOOL_NAME = toMcpToolName('docs.showStory');

type DocsMethod = 'list' | 'show' | 'showStory';

const ctx: ToolsetCtx = {
  transport: 'mcp',
  getService: () => {
    throw new Error('Open services are not available in a hosted Storybook.');
  },
};

// A source without a URL is this Storybook itself, so only one with a URL makes a composition.
export function isComposition(sources: Source[] | undefined): sources is Source[] {
  return !!sources?.some((source) => source.url);
}

/**
 * The composed sources this request serves, or nothing when this Storybook stands alone.
 *
 * Building the accesses is the shared helper's job, so hosted and dev-server compositions cannot
 * drift apart.
 */
function getSources(context: StorybookContext | undefined): DocsSource[] | undefined {
  const sources = context?.sources;
  if (!isComposition(sources)) {
    return undefined;
  }

  return createCompositionDocsSources({
    sources,
    manifestProvider: context?.manifestProvider,
    getRequest: () => context?.request,
    resolveEntry: context?.resolveEntry,
  });
}

/**
 * Builds the toolset for one request.
 *
 * The manifests, the provider and the composed sources all belong to the request being served, so
 * the toolset is assembled per call. It is a plain object of schemas and functions, which is why
 * that is cheap enough to do rather than threading request state through a shared instance.
 */
function toolsetFor(context: StorybookContext | undefined): DocsToolset {
  const sources = getSources(context);
  if (sources) {
    return createCoreDocsToolset({ sources });
  }

  return createCoreDocsToolset({
    docsAccess: createProviderDocsAccess({
      manifestProvider: context?.manifestProvider,
      getRequest: () => context?.request,
      resolveEntry: context?.resolveEntry,
    }),
  });
}

/**
 * Metadata is read from a toolset with no access behind it: names, titles, descriptions and schemas
 * are static, and only `multiSource` changes them.
 */
function metadataToolset(multiSource: boolean): DocsToolset {
  const unavailable = { list: async () => emptyManifests(), resolve: async () => undefined };
  return multiSource
    ? createCoreDocsToolset({
        sources: [{ source: { id: 'local', title: 'Local' }, access: unavailable }],
      })
    : createCoreDocsToolset({ docsAccess: unavailable });
}

/**
 * What an embedder needs to register one of these tools on its own server.
 *
 * The type is written out rather than inferred: the schemas come from the bundled core toolset, so
 * an inferred signature would name valibot types this package's `.d.ts` cannot reference.
 */
export type DocsToolMetadata = {
  name: string;
  title: string;
  description: string;
  schema: GenericSchema;
  outputSchema?: GenericSchema;
};

export function toolMetadata(method: DocsMethod, multiSource: boolean): DocsToolMetadata {
  const definition = metadataToolset(multiSource).methods[method];
  const outputSchema = outputSchemaOf(definition);

  return {
    name: toMcpToolName(`docs.${method}`),
    title: definition.title,
    description: resolveToolsetDescription(definition.description, ctx),
    schema: definition.input,
    ...(outputSchema ? { outputSchema } : {}),
  };
}

export function getListAllDocumentationToolMetadata(options?: {
  multiSource?: boolean;
}): DocsToolMetadata {
  return toolMetadata('list', !!options?.multiSource);
}

export function getDocumentationToolMetadata(options?: {
  multiSource?: boolean;
}): DocsToolMetadata {
  return toolMetadata('show', !!options?.multiSource);
}

export function getStoryDocumentationToolMetadata(options?: {
  multiSource?: boolean;
}): DocsToolMetadata {
  return toolMetadata('showStory', !!options?.multiSource);
}

/**
 * No docs method declares an output schema today, so the literal-inferred method types omit the
 * property; reading it structurally lets a method that gains one publish it without edits here.
 */
function outputSchemaOf(definition: unknown): GenericSchema | undefined {
  return (definition as { output?: GenericSchema }).output;
}

/**
 * Whether an error's prose speaks to the agent and names its own recovery.
 *
 * The trait is a property read, not a class list: it travels with the instance even across bundle
 * copies.
 */
function isAgentFacingError(error: unknown): error is Error {
  return error instanceof Error && (error as { agentFacing?: boolean }).agentFacing === true;
}

/**
 * Narrows outcome data to the published output contract.
 *
 * A mismatch is a maintainer bug, thrown as a plain error — core's typed class lives outside this
 * package's dependency-light closure — and lands in the generic catch below, which logs it and
 * reports it as an unexpected failure.
 */
async function toStructuredContent(
  outputSchema: GenericSchema | undefined,
  data: unknown
): Promise<Record<string, unknown> | undefined> {
  if (!outputSchema || data === undefined) {
    return undefined;
  }
  const result = await outputSchema['~standard'].validate(data);
  if (result.issues) {
    // Validation issues embed the rejected input, which can be large or circular — the diagnostic
    // must never throw or balloon while reporting the real bug.
    let serialized: string;
    try {
      serialized = JSON.stringify(result.issues)?.slice(0, 2000) ?? String(result.issues);
    } catch {
      serialized = `${result.issues.length} issue(s) that could not be serialized`;
    }
    throw new Error(`Toolset output did not match its published output schema: ${serialized}`);
  }
  return result.value as Record<string, unknown>;
}

/**
 * Runs one method against the request's toolset and unwraps its outcome into an MCP result.
 *
 * A manifest that cannot be fetched or parsed is reported as tool output rather than thrown, so the
 * agent reads why instead of receiving a transport error. `data` is undefined in that case, which
 * is how the callers know to skip their telemetry hooks.
 */
async function call(method: DocsMethod, input: unknown, context: StorybookContext | undefined) {
  try {
    const definition = toolsetFor(context).methods[method];
    const outcome = await (
      definition.handler as (i: unknown, c: ToolsetCtx) => Promise<ToolsetOutcome<unknown>>
    )(input, ctx);
    const structuredContent = await toStructuredContent(outputSchemaOf(definition), outcome.data);
    const blocks = Array.isArray(outcome.markdown) ? outcome.markdown : [outcome.markdown];

    return {
      data: outcome.data,
      result: {
        content: blocks.map((text) => ({ type: 'text' as const, text })),
        ...(structuredContent !== undefined ? { structuredContent } : {}),
        ...(outcome.ok ? {} : { isError: true as const }),
      },
    };
  } catch (error) {
    // An agent-facing error is surfaced as-is instead of being wrapped as an unexpected failure.
    if (isAgentFacingError(error)) {
      return {
        data: undefined,
        result: {
          content: [{ type: 'text' as const, text: error.message }],
          isError: true as const,
        },
      };
    }
    // Everything except the two designed answers (a source that needs its own MCP, an unreadable
    // manifest) is a bug whose only other evidence would be some agent's transcript. `console`
    // rather than a logger, because this package stays dependency-light and runtime-agnostic.
    if (!(error instanceof RequiresOwnMcpError) && !(error instanceof ManifestGetError)) {
      console.error(error);
    }
    return { data: undefined, result: errorToMCPContent(error) };
  }
}

export const documentationHandlers = {
  async list(input: unknown, context: StorybookContext | undefined) {
    const { data, result } = await call('list', input, context);
    const listing = data as DocsListOutput | undefined;
    const manifests = listing && selectReportedManifests(listing);
    if (manifests && context?.onListAllDocumentation) {
      await context.onListAllDocumentation({
        context,
        manifests,
        resultText: result.content[0].text,
        ...(listing.sources ? { sources: listing.sources.map(toSourceManifests) } : {}),
      });
    }
    return result;
  },

  async show(input: unknown, context: StorybookContext | undefined) {
    const { data, result } = await call('show', input, context);
    if (data && context?.onGetDocumentation) {
      const { entry, resolvedStorybookId } = data as DocsShowOutput;
      const foundDocumentation = entry?.kind === 'component' ? entry.component : entry?.doc;
      const params = { context, input: input as { id: string; storybookId?: string } };
      await context.onGetDocumentation(
        foundDocumentation
          ? {
              ...params,
              foundDocumentation,
              resultText: result.content[0].text,
              resolvedStorybookId,
            }
          : params
      );
    }
    return result;
  },

  async showStory(input: unknown, context: StorybookContext | undefined) {
    return (await call('showStory', input, context)).result;
  },
};

type ObjectJsonSchema = { type: 'object'; [keyword: string]: unknown };

export type DocsTool = {
  name: string;
  title: string;
  description: string;
  inputSchema: ObjectJsonSchema;
  outputSchema?: ObjectJsonSchema;
  handler: (input: unknown) => Promise<{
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

/** Create portable MCP documentation tools bound to a Storybook context. */
export async function createDocsToolset(context: StorybookContext = {}): Promise<{
  tools: DocsTool[];
}> {
  const adapter = new ValibotJsonSchemaAdapter();
  const multiSource = isComposition(context.sources);
  const methods: DocsMethod[] = ['list', 'showStory', 'show'];

  const tools = await Promise.all(
    methods.map(async (method): Promise<DocsTool> => {
      const { schema, outputSchema, ...metadata } = toolMetadata(method, multiSource);

      return {
        ...metadata,
        inputSchema: await toObjectJsonSchema(adapter, schema),
        ...(outputSchema ? { outputSchema: await toObjectJsonSchema(adapter, outputSchema) } : {}),
        async handler(input) {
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

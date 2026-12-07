import type { McpServer } from 'tmcp';

import type { StorybookContext } from '../types.ts';
import {
  documentationHandlers,
  isComposition,
  toolMetadata,
  type DocsToolMetadata,
} from './docs-toolset.ts';

export {
  getDocumentationToolMetadata,
  getListAllDocumentationToolMetadata,
  getStoryDocumentationToolMetadata,
  GET_STORY_TOOL_NAME,
  GET_TOOL_NAME,
  LIST_TOOL_NAME,
  type DocsToolMetadata,
} from './docs-toolset.ts';

type Server = McpServer<any, StorybookContext>;
type ToolEnabled = Parameters<Server['tool']>[0]['enabled'];

// tmcp reads a registered tool's schema on every `tools/list` and `tools/call`, inside the request's
// context, so the getters publish the shape that request's sources call for.
function requestMetadata(
  server: Server,
  method: Parameters<typeof toolMetadata>[0],
  options: { multiSource?: boolean } | undefined
): DocsToolMetadata {
  const single = toolMetadata(method, false);
  const composed = toolMetadata(method, true);
  const current = () =>
    (options?.multiSource ?? isComposition(server.ctx.custom?.sources)) ? composed : single;
  const { name, title, description } = current();

  return {
    name,
    title,
    description,
    get schema() {
      return current().schema;
    },
    get outputSchema() {
      return current().outputSchema;
    },
  };
}

/**
 * The one place this package crosses the tmcp type-inference boundary: tmcp types a tool's metadata
 * and handler from a literal schema generic, but these schemas come from the bundled core toolset
 * and resolve only at runtime, so registration steps out of that inference here.
 *
 * The metadata object is handed over as is, not copied: its schema getter must keep answering per
 * request after registration.
 */
function registerTool(
  server: Server,
  metadata: DocsToolMetadata,
  enabled: ToolEnabled | undefined,
  handler: (input: never) => Promise<unknown>
): void {
  if (enabled !== undefined) {
    Object.assign(metadata, { enabled });
  }
  server.tool(metadata as never, handler as never);
}

export async function addListAllDocumentationTool(
  server: Server,
  enabled?: ToolEnabled,
  options?: { multiSource?: boolean }
) {
  registerTool(server, requestMetadata(server, 'list', options), enabled, (input) =>
    documentationHandlers.list(input, server.ctx.custom)
  );
}

export async function addGetDocumentationTool(
  server: Server,
  enabled?: ToolEnabled,
  options?: { multiSource?: boolean }
) {
  registerTool(server, requestMetadata(server, 'show', options), enabled, (input) =>
    documentationHandlers.show(input, server.ctx.custom)
  );
}

export async function addGetStoryDocumentationTool(
  server: Server,
  enabled?: ToolEnabled,
  options?: { multiSource?: boolean }
) {
  registerTool(server, requestMetadata(server, 'showStory', options), enabled, (input) =>
    documentationHandlers.showStory(input, server.ctx.custom)
  );
}

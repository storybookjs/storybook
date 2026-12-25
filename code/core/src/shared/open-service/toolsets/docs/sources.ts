/**
 * Composed Storybook sources.
 *
 * A composition serves several Storybooks through one MCP endpoint: the local one plus every
 * `refs` entry. Each source is read independently, so one unreachable or private source degrades
 * to a message in its own section rather than failing the whole listing.
 */

import { getToolName } from '../../toolset-names.ts';
import type { AllManifests } from './manifest-formatter/manifest-types.ts';

const mcpTool = getToolName({ transport: 'mcp' });

/** One Storybook in a composition. The local source has no `url`. */
export type Source = {
  /** Stable identifier, used as the `storybookId` tool input. */
  id: string;
  /** Human-readable title, used as the section header when listing. */
  title: string;
  /** Remote URL; undefined for the local Storybook. */
  url?: string;
};

export type SourceWithUrl = Source & { url: string };

/** Guidance for a source that can only be read through its own MCP endpoint. */
export type RequiresOwnMcpNotice = {
  kind: 'requires-own-mcp';
  endpoint: string;
};

/**
 * One source's contribution to a composed listing. Exactly one of `manifests`, `error` or `notice`
 * carries the outcome, so a failing source occupies its own section instead of the whole listing.
 */
export type SourceListing = {
  source: Source;
  manifests?: AllManifests;
  error?: string;
  notice?: RequiresOwnMcpNotice;
};

export function getSourceMcpEndpoint(source: SourceWithUrl): string {
  const base = new URL(source.url);
  base.pathname = `${base.pathname.replace(/\/$/, '')}/`;
  return new URL('mcp', base).toString();
}

/**
 * Format what a listing prints in place of the components of a private composed Storybook.
 *
 * Its credentials belong to the user, so the text sends the agent to that Storybook's own MCP
 * server, or to the user when that server is not connected yet.
 */
export function formatRequiresOwnMcpNotice(
  source: Source,
  endpoint: string,
  options: { includeHeader?: boolean } = {}
): string {
  const parts: string[] = [];

  if (options.includeHeader ?? true) {
    parts.push(`# ${source.title}`);
    parts.push(`id: ${source.id}`);
    parts.push('');
  }

  parts.push(
    'This Storybook is private, so its components are not listed here. Only its own MCP server lists them:'
  );
  parts.push(endpoint);
  parts.push('');
  parts.push(
    `With that MCP server in your tools (named \`${source.id}\`, unless the user chose another name): call its \`${mcpTool('docs.list')}\` and \`${mcpTool('docs.show')}\` tools for these components.`
  );
  parts.push(
    `Without it: do not add a component or a native element that this Storybook could have, because you cannot see which components exist already. End your turn and ask the user to add that URL to this agent as an MCP server named \`${source.id}\`, to sign in when asked, and to start a new session. Go on without these components only after the user says so.`
  );

  return parts.join('\n');
}

export class RequiresOwnMcpError extends Error {
  public readonly source: SourceWithUrl;
  public readonly endpoint: string;

  constructor(source: SourceWithUrl) {
    const endpoint = getSourceMcpEndpoint(source);
    super(formatRequiresOwnMcpNotice(source, endpoint));
    this.name = 'RequiresOwnMcpError';
    this.source = source;
    this.endpoint = endpoint;
  }
}

/** Thrown when a manifest cannot be fetched or does not parse. */
export class ManifestGetError extends Error {
  public readonly url: string;
  public override readonly cause?: Error;

  constructor(message: string, url?: string, cause?: Error) {
    super(message);
    this.name = 'ManifestGetError';
    this.url = url ?? 'No source URL provided';
    this.cause = cause;
  }
}

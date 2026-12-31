import type { ToolsetCtx } from './toolset-definition.ts';

/**
 * The longest tool result that each agent hands to its model whole. A longer result is saved to a
 * file and replaced by its path and an excerpt, or has its middle deleted (Codex).
 *
 * Some agents count characters and others bytes; a comment says which where it matters. A result
 * is measured in UTF-8 bytes against either, which is never the more lenient of the two.
 *
 * `mcp` is the limit on the text of an MCP tool result. `cli` is the limit on the output of the
 * agent's shell tool, which is what reads `storybook tools`.
 *
 * The keys are the agent names that `detectAgent` reports. Read from each agent's source code or
 * documentation in December 2026, except where a comment says the number was only observed.
 */
type AgentOutputLimit = { mcp: number; cli: number };

/**
 * For an agent that is not detected, or whose limits are not known. A result of this size arrives
 * whole in these agents, which `detectAgent` cannot detect:
 *
 * - Kilo Code and Crush: 51,200 bytes or 2,000 lines. Crush allows less on a model whose context
 *   window is under 75,000 tokens.
 * - claude.ai and Claude Desktop chat: about 150,000 characters.
 * - Zed's agent: no limit.
 * - T3 Code: the limit of the agent it drives.
 *
 * It is also under the limit of every detected agent below except GitHub Copilot, and Cursor's
 * shell tool.
 */
export const DEFAULT_MOST_TOOLS = 30_000;

/**
 * Small enough to also arrive whole in these agents, which `detectAgent` cannot detect:
 *
 * - Cline: 8,000 characters.
 * - Mistral Vibe: about 16,000 characters.
 * - GitHub Copilot in VS Code, when its terminal does not identify it: 8,192 characters.
 */
export const DEFAULT_CONSERVATIVE = 8_000;

/** OpenCode, Kilo Code, Crush and Goose's shell tool cut a result at this many lines, whatever its size. */
export const MAX_OUTPUT_LINES = 2_000;

const CLAUDE: AgentOutputLimit = {
  // Claude Code saves an MCP text result over 50,000 characters to a file.
  mcp: 50_000,
  // Its Bash tool keeps about 30,000 characters inline.
  cli: 30_000,
};

export const AGENT_OUTPUT_LIMITS: Record<string, AgentOutputLimit> = {
  claude: CLAUDE,
  // What the runtime instance registry calls a Storybook that Claude's preview launcher started.
  'claude-preview': CLAUDE,
  // 10,000 estimated tokens at 4 bytes each, plus a 20% allowance. Codex deletes the middle of a
  // longer result and saves nothing.
  codex: { mcp: 48_000, cli: 48_000 },
  // `tools.truncateToolOutputThreshold`.
  gemini: { mcp: 40_000, cli: 40_000 },
  // `tool_output.max_bytes`, in bytes.
  opencode: { mcp: 51_200, cli: 51_200 },
  // The name covers Copilot in VS Code (8,192 characters for a tool result, 20,000 for its terminal)
  // and Copilot CLI (20,480 bytes for both), so each value is the smaller of the two.
  copilot: { mcp: 8_192, cli: 20_000 },
  // 200,000 characters for an MCP text block; 50,000 bytes for its shell tool.
  goose: { mcp: 200_000, cli: 50_000 },
  // Observed by users of Kiro IDE; Kiro documents no limit.
  kiro: { mcp: 30_000, cli: 30_000 },
  // Cursor saves a large MCP result to a file at a threshold it does not publish. Users observed
  // its shell tool keeping 20,000 characters.
  cursor: { mcp: DEFAULT_MOST_TOOLS, cli: 20_000 },
};

/** The longest text this call's agent hands to its model whole. */
export function getMaxOutputSize({ agent, transport }: Pick<ToolsetCtx, 'agent' | 'transport'>) {
  const name = agent?.toLowerCase();
  // Own keys only: `AI_AGENT` can hold any name, such as `constructor`.
  if (name === undefined || !Object.hasOwn(AGENT_OUTPUT_LIMITS, name)) {
    return DEFAULT_MOST_TOOLS;
  }
  const limit = AGENT_OUTPUT_LIMITS[name];
  // A script that calls the tools through the SDK prints for the agent's shell tool, like the CLI.
  return transport === 'mcp' ? limit.mcp : limit.cli;
}

const encoder = new TextEncoder();

/**
 * Whether the agent of this call hands `text` to its model whole. Sizes are compared in UTF-8
 * bytes: some agents count bytes and others characters, and a text has at least as many bytes.
 */
export function fitsAgentOutput(text: string, ctx: Pick<ToolsetCtx, 'agent' | 'transport'>) {
  if (encoder.encode(text).length > getMaxOutputSize(ctx)) {
    return false;
  }
  let lines = 1;
  for (let at = text.indexOf('\n'); at !== -1; at = text.indexOf('\n', at + 1)) {
    lines++;
  }
  return lines <= MAX_OUTPUT_LINES;
}

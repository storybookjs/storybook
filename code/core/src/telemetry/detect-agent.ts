import { detectAgent as stdEnvDetectAgent } from 'std-env';

import { CLAUDE_PREVIEW_AGENT_NAME } from '../shared/constants/agent-provenance.ts';
import { isClaudePreviewLaunch } from '../shared/utils/agent-environment.ts';

export type AgentInfo = {
  /**
   * The name of the detected AI coding agent (e.g. `claude`, `gemini`, `codex`, `cursor`). Can be
   * any value supported by std-env or explicitly set via the `AI_AGENT` environment variable, or
   * `claude-preview` for a Storybook that Claude's preview launcher started.
   */
  name: string;
};

export type AgentDetection = AgentInfo | undefined;

/**
 * Detect whether an AI agent is likely running this process.
 *
 * std-env reads the variables that agents set for the commands they run. Claude's preview launcher
 * sets none of them on the Storybook it starts, so that one is recognized by its own mark.
 */
export const detectAgent = (): AgentDetection => {
  const { name } = stdEnvDetectAgent();
  if (name) {
    return { name };
  }
  if (isClaudePreviewLaunch()) {
    return { name: CLAUDE_PREVIEW_AGENT_NAME };
  }
  return undefined;
};

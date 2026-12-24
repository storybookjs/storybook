import { isCI } from 'storybook/internal/common';

import { detectProvider } from 'std-env';

import { detectAgent } from './detect-agent.ts';

export interface RunEnvironment {
  /** True when this run must not write to the project. */
  ci: boolean;
  ciProvider?: string;
  agent?: string;
}

/**
 * Tell a CI run from a local one. A detected CI provider is always CI. The `CI` variable alone is
 * CI only when no agent runs: agents set it on local machines and in sandboxes to make commands end.
 */
export function detectRunEnvironment(): RunEnvironment {
  const provider = detectProvider();
  // std-env also detects hosts that are no CI, such as CodeSandbox and StackBlitz.
  const ciProvider = provider.name && provider.ci !== false ? provider.name : undefined;
  const agent = detectAgent()?.name;
  return {
    ci: ciProvider !== undefined || (isCI() === true && agent === undefined),
    ...(ciProvider && { ciProvider }),
    ...(agent && { agent }),
  };
}

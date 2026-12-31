import { describe, expect, it } from 'vitest';

import {
  AGENT_OUTPUT_LIMITS,
  DEFAULT_CONSERVATIVE,
  DEFAULT_MOST_TOOLS,
  MAX_OUTPUT_LINES,
  fitsAgentOutput,
  getMaxOutputSize,
} from './agent-output-limits.ts';

describe('getMaxOutputSize', () => {
  it('gives a detected agent its own limit for the transport that carries the result', () => {
    expect(getMaxOutputSize({ agent: 'claude', transport: 'mcp' })).toBe(50_000);
    expect(getMaxOutputSize({ agent: 'claude', transport: 'cli' })).toBe(30_000);
    expect(getMaxOutputSize({ agent: 'copilot', transport: 'mcp' })).toBe(8_192);
    expect(getMaxOutputSize({ agent: 'goose', transport: 'sdk' })).toBe(50_000);
  });

  it('reads an agent name whatever its case, as `AI_AGENT` can spell it', () => {
    expect(getMaxOutputSize({ agent: 'Codex', transport: 'mcp' })).toBe(48_000);
  });

  it('falls back to the limit most agents accept when none is detected or known', () => {
    expect(getMaxOutputSize({ transport: 'mcp' })).toBe(DEFAULT_MOST_TOOLS);
    expect(getMaxOutputSize({ agent: 'junie', transport: 'cli' })).toBe(DEFAULT_MOST_TOOLS);
  });

  it('treats a name that only an object prototype has as unknown', () => {
    expect(getMaxOutputSize({ agent: 'constructor', transport: 'mcp' })).toBe(DEFAULT_MOST_TOOLS);
    expect(
      fitsAgentOutput('a'.repeat(DEFAULT_MOST_TOOLS + 1), {
        agent: 'constructor',
        transport: 'cli',
      })
    ).toBe(false);
  });

  it('keeps the conservative limit under every limit of a detected agent', () => {
    const limits = Object.values(AGENT_OUTPUT_LIMITS).flatMap(({ mcp, cli }) => [mcp, cli]);

    expect(Math.min(...limits)).toBeGreaterThanOrEqual(DEFAULT_CONSERVATIVE);
  });
});

describe('fitsAgentOutput', () => {
  const ctx = { agent: 'copilot', transport: 'mcp' } as const;

  it('accepts a text up to the limit and rejects a longer one', () => {
    expect(fitsAgentOutput('a'.repeat(8_192), ctx)).toBe(true);
    expect(fitsAgentOutput('a'.repeat(8_193), ctx)).toBe(false);
  });

  it('counts bytes, so non-ASCII text reaches the limit in fewer characters', () => {
    expect(fitsAgentOutput('é'.repeat(4_096), ctx)).toBe(true);
    expect(fitsAgentOutput('é'.repeat(4_097), ctx)).toBe(false);
  });

  it('rejects a text of more lines than agents keep, however short', () => {
    const goose = { agent: 'goose', transport: 'mcp' } as const;

    expect(fitsAgentOutput('a\n'.repeat(MAX_OUTPUT_LINES - 1), goose)).toBe(true);
    expect(fitsAgentOutput('a\n'.repeat(MAX_OUTPUT_LINES), goose)).toBe(false);
  });
});

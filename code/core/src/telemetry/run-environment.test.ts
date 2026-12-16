import { beforeEach, describe, expect, it, vi } from 'vitest';

import { detectAgentName, detectCIProvider, detectRunEnvironment } from './run-environment';

beforeEach(() => {
  vi.unstubAllEnvs();
  for (const name of [
    'CI',
    'AI_AGENT',
    'CLAUDECODE',
    'CLAUDE_CODE',
    'CODEX_SANDBOX',
    'CODEX_THREAD_ID',
    'CURSOR_AGENT',
    'GITHUB_ACTIONS',
    'GITLAB_CI',
    'CIRCLECI',
    'JENKINS_URL',
    'BUILDKITE',
    'NETLIFY',
    'VERCEL',
    'VERCEL_ENV',
    'STACKBLITZ',
    'CODESANDBOX_HOST',
    'CODESANDBOX_SSE',
  ]) {
    vi.stubEnv(name, undefined);
  }
});

describe('detectCIProvider', () => {
  it('names the CI provider from its variable', () => {
    expect(detectCIProvider({ GITHUB_ACTIONS: 'true' })).toBe('github_actions');
    expect(detectCIProvider({ GITLAB_CI: 'true' })).toBe('gitlab');
    expect(detectCIProvider({ CIRCLECI: 'true' })).toBe('circle');
    expect(detectCIProvider({ JENKINS_URL: 'http://jenkins' })).toBe('jenkins');
  });

  it('is undefined without a provider variable', () => {
    expect(detectCIProvider({})).toBeUndefined();
  });

  it('does not count a host that is no CI', () => {
    expect(detectCIProvider({ VERCEL: '1' })).toBeUndefined();
    expect(detectCIProvider({ CODESANDBOX_HOST: 'x' })).toBeUndefined();
  });
});

describe('detectAgentName', () => {
  it('names the agent from its variable', () => {
    expect(detectAgentName({ CLAUDECODE: '1' })).toBe('claude');
    expect(detectAgentName({ CODEX_SANDBOX: 'seatbelt' })).toBe('codex');
    expect(detectAgentName({ CURSOR_AGENT: '1' })).toBe('cursor');
  });

  it('takes the name from AI_AGENT first', () => {
    expect(detectAgentName({ AI_AGENT: 'Custom', CLAUDECODE: '1' })).toBe('custom');
    expect(detectAgentName({ AI_AGENT: 'github_copilot_cloud_agent' })).toBe('copilot');
  });

  it('is undefined without an agent variable', () => {
    expect(detectAgentName({})).toBeUndefined();
  });
});

describe('detectRunEnvironment', () => {
  it('is local with no CI variable, provider or agent', () => {
    expect(detectRunEnvironment()).toEqual({ ci: false });
  });

  it('is CI with a CI provider, also when an agent runs there', () => {
    vi.stubEnv('GITHUB_ACTIONS', 'true');
    vi.stubEnv('CLAUDECODE', '1');

    expect(detectRunEnvironment()).toEqual({
      ci: true,
      ciProvider: 'github_actions',
      agent: 'claude',
    });
  });

  it('is CI with only the CI variable', () => {
    vi.stubEnv('CI', 'true');

    expect(detectRunEnvironment()).toEqual({ ci: true });
  });

  it('is local with the CI variable and an agent, but no CI provider', () => {
    vi.stubEnv('CI', '1');
    vi.stubEnv('CLAUDECODE', '1');

    expect(detectRunEnvironment()).toEqual({ ci: false, agent: 'claude' });
  });

  it('is local with CI=false', () => {
    vi.stubEnv('CI', 'false');

    expect(detectRunEnvironment()).toEqual({ ci: false });
  });

  it('does not count a host that is no CI', () => {
    vi.stubEnv('VERCEL', '1');

    expect(detectRunEnvironment()).toEqual({ ci: false });
  });
});

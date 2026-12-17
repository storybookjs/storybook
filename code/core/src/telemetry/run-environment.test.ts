import { beforeEach, describe, expect, it, vi } from 'vitest';

import { detectAgentName, detectProvider, detectRunEnvironment } from './run-environment';

// Every variable that the tables read, so the machine that runs the tests does not change them.
const TABLE_VARIABLES = [
  'AI_AGENT',
  'CLAUDECODE',
  'CLAUDE_CODE',
  'REPL_ID',
  'GEMINI_CLI',
  'CODEX_SANDBOX',
  'CODEX_THREAD_ID',
  'OPENCODE',
  'AUGMENT_AGENT',
  'GOOSE_PROVIDER',
  'CURSOR_AGENT',
  'EDITOR',
  'TERM_PROGRAM',
  'GITHUB_ACTIONS',
  'CIRCLECI',
  'GITLAB_CI',
  'BUILDKITE',
  'JENKINS_URL',
  'TRAVIS',
  'NETLIFY',
  'NETLIFY_LOCAL',
  'VERCEL',
  'VERCEL_ENV',
  'NOW_BUILDER',
  'CODESANDBOX_SSE',
  'CODESANDBOX_HOST',
  'STACKBLITZ',
  'SHELL',
];

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv('CI', undefined);
  for (const name of TABLE_VARIABLES) {
    vi.stubEnv(name, undefined);
  }
  // The `pi` agent is found from PATH.
  vi.stubEnv('PATH', '/usr/bin');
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

  it('does not count a host that the table marks as no CI', () => {
    vi.stubEnv('CODESANDBOX_HOST', 'example.csb.app');

    expect(detectRunEnvironment()).toEqual({ ci: false });
  });
});

describe('detectProvider', () => {
  it.each([
    ['CIRCLECI', 'circle'],
    ['GITLAB_CI', 'gitlab'],
    ['BUILDKITE', 'buildkite'],
    ['JENKINS_URL', 'jenkins'],
  ])('names the provider from %s as %s', (variable, name) => {
    vi.stubEnv(variable, 'true');

    expect(detectProvider()).toEqual({ name });
  });

  it('marks Vercel at runtime as no CI, but its build as CI', () => {
    vi.stubEnv('VERCEL', '1');
    expect(detectProvider()).toEqual({ name: 'vercel', ci: false });

    vi.stubEnv('NOW_BUILDER', '1');
    expect(detectProvider()).toEqual({ name: 'vercel' });
  });

  it('finds no provider without its variables', () => {
    expect(detectProvider()).toEqual({ name: '', ci: false });
  });
});

describe('detectAgentName', () => {
  it('prefers AI_AGENT, in lower case', () => {
    vi.stubEnv('AI_AGENT', 'MyAgent');
    vi.stubEnv('CLAUDECODE', '1');

    expect(detectAgentName()).toBe('myagent');
  });

  it.each([
    ['CODEX_THREAD_ID', 'abc', 'codex'],
    ['GEMINI_CLI', '1', 'gemini'],
    ['CURSOR_AGENT', '1', 'cursor'],
    ['TERM_PROGRAM', 'kiro', 'kiro'],
    ['PATH', '/home/me/.pi/agent/bin:/usr/bin', 'pi'],
  ])('finds the agent from %s=%s as %s', (variable, value, name) => {
    vi.stubEnv(variable, value);

    expect(detectAgentName()).toBe(name);
  });

  it('finds no agent without its variables', () => {
    expect(detectAgentName()).toBeUndefined();
  });
});

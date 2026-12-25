import { beforeEach, describe, expect, it, vi } from 'vitest';

import { detectProvider } from 'std-env';

import { detectAgent } from './detect-agent.ts';
import { detectRunEnvironment } from './run-environment.ts';

vi.mock('std-env', { spy: true });
vi.mock('./detect-agent.ts', { spy: true });

const NO_PROVIDER = { name: '', ci: false };

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv('CI', undefined);
  vi.mocked(detectProvider).mockReturnValue(NO_PROVIDER);
  vi.mocked(detectAgent).mockReturnValue(undefined);
});

describe('detectRunEnvironment', () => {
  it('is local with no CI variable, provider or agent', () => {
    expect(detectRunEnvironment()).toEqual({ ci: false });
  });

  it('is CI with a CI provider, also when an agent runs there', () => {
    vi.mocked(detectProvider).mockReturnValue({ name: 'github_actions' });
    vi.mocked(detectAgent).mockReturnValue({ name: 'claude' });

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
    vi.mocked(detectAgent).mockReturnValue({ name: 'claude' });

    expect(detectRunEnvironment()).toEqual({ ci: false, agent: 'claude' });
  });

  it('is local with CI=false', () => {
    vi.stubEnv('CI', 'false');

    expect(detectRunEnvironment()).toEqual({ ci: false });
  });

  it('does not count a host that std-env marks as no CI', () => {
    vi.mocked(detectProvider).mockReturnValue({ name: 'stackblitz', ci: false });

    expect(detectRunEnvironment()).toEqual({ ci: false });
  });
});

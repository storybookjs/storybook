import { afterEach, describe, expect, it, vi } from 'vitest';

import { isPreservingSymlinks } from './symlinks.ts';

describe('isPreservingSymlinks', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it.each([
    [{}, [], false],
    [{ NODE_PRESERVE_SYMLINKS: '1' }, [], true],
    [{ NODE_PRESERVE_SYMLINKS: '0' }, [], false],
    [{ NODE_OPTIONS: '--max-old-space-size=4096 --preserve-symlinks' }, [], true],
    [{ NODE_OPTIONS: '--preserve-symlinks-main' }, [], false],
    [{}, ['--preserve-symlinks'], true],
    [{}, ['--preserve-symlinks-main'], false],
  ])('env %j with execArgv %j returns %s', (env, execArgv, expected) => {
    vi.stubEnv('NODE_PRESERVE_SYMLINKS', '');
    vi.stubEnv('NODE_OPTIONS', '');
    for (const [key, value] of Object.entries(env)) {
      vi.stubEnv(key, value as string);
    }
    vi.spyOn(process, 'execArgv', 'get').mockReturnValue(execArgv);
    expect(isPreservingSymlinks()).toBe(expected);
  });
});

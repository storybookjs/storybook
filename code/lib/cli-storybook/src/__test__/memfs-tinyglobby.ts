import type { GlobOptions } from 'tinyglobby';
import { vi } from 'vitest';

// Runs the real tinyglobby on the memfs volume instead of the disk.
export const memfsTinyglobby = async (
  importOriginal: () => Promise<typeof import('tinyglobby')>
) => {
  const actual = await importOriginal();
  const { fs } = await import('memfs');
  type Options = Omit<GlobOptions, 'patterns'>;

  // On Windows, tinyglobby resolves a cwd without a drive, such as `/project`, to `C:/project`.
  const withoutDrive = (files: string[], options?: Options) => {
    const cwd = options?.cwd?.toString();
    return cwd && !/^[A-Za-z]:/.test(cwd)
      ? files.map((file) => file.replace(/^[A-Za-z]:/, ''))
      : files;
  };

  return {
    ...actual,
    glob: vi.fn(async (patterns: string | string[], options?: Options) =>
      withoutDrive(await actual.glob(patterns, { ...options, fs: fs as never }), options)
    ),
    globSync: vi.fn((patterns: string | string[], options?: Options) =>
      withoutDrive(actual.globSync(patterns, { ...options, fs: fs as never }), options)
    ),
  };
};

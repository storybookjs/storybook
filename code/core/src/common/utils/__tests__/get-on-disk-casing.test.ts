import { existsSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getOnDiskCasing } from '../get-on-disk-casing.ts';

vi.mock('node:fs', { spy: true });

const root = resolve('/project');

const tree: Record<string, string[]> = {
  [root]: ['App', '.storybook'],
  [join(root, 'App')]: ['Stories'],
};

const entriesOf = (path: string) => {
  const key = Object.keys(tree).find((k) => k.toLowerCase() === path.toLowerCase());
  return key ? tree[key] : undefined;
};

const existsCaseInsensitive = (path: string) =>
  Object.entries(tree).some(([dir, names]) =>
    names.some((name) => join(dir, name).toLowerCase() === path.toLowerCase())
  );

describe('getOnDiskCasing', () => {
  beforeEach(() => {
    vi.mocked(readdirSync).mockImplementation(((path: string) => {
      const names = entriesOf(path);
      if (!names) {
        throw new Error('ENOENT');
      }
      return names;
    }) as unknown as typeof readdirSync);
    vi.mocked(existsSync).mockImplementation((path) => existsCaseInsensitive(String(path)));
  });

  it('uses the on-disk name for segments with different casing', () => {
    expect(getOnDiskCasing(root, join(root, 'app', 'stories'))).toBe(join(root, 'App', 'Stories'));
  });

  it('keeps a path that already has the on-disk casing', () => {
    expect(getOnDiskCasing(root, join(root, 'App', 'Stories'))).toBe(join(root, 'App', 'Stories'));
  });

  it('handles paths that go above the starting directory', () => {
    expect(getOnDiskCasing(join(root, '.storybook'), join(root, 'app'))).toBe(join(root, 'App'));
  });

  it('resolves a relative starting directory against the current working directory', () => {
    expect(getOnDiskCasing(relative(process.cwd(), root), join(root, 'app', 'stories'))).toBe(
      join(root, 'App', 'Stories')
    );
  });

  it('keeps segments that do not exist', () => {
    expect(getOnDiskCasing(root, join(root, 'app', 'missing'))).toBe(join(root, 'App', 'missing'));
  });

  describe('on a case-sensitive file system', () => {
    beforeEach(() => {
      vi.mocked(existsSync).mockReturnValue(false);
    });

    it('keeps the casing', () => {
      expect(getOnDiskCasing(root, join(root, 'app'))).toBe(join(root, 'app'));
    });
  });

  describe('when a directory cannot be read', () => {
    beforeEach(() => {
      vi.mocked(readdirSync).mockImplementation(() => {
        throw new Error('EACCES');
      });
    });

    it('returns the input', () => {
      expect(getOnDiskCasing(root, join(root, 'app', 'stories'))).toBe(join(root, 'app', 'stories'));
    });
  });
});

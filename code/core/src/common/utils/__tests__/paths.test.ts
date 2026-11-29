import { dirname, join, resolve, sep } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import * as find from 'empathic/find';
// eslint-disable-next-line depend/ban-dependencies
import slash from 'slash';

import { getProjectRoot, getWorkingDir, normalizeStoryPath } from '../paths.ts';

vi.mock('empathic/find');

describe('paths - normalizeStoryPath()', () => {
  it('returns a path starting with "./" unchanged', () => {
    const filename = `.${sep}${join('src', 'Comp.story.js')}`;
    expect(normalizeStoryPath(filename)).toEqual(filename);
  });

  it('returns a path starting with "../" unchanged', () => {
    const filename = join('..', 'src', 'Comp.story.js');
    expect(normalizeStoryPath(filename)).toEqual(filename);
  });

  it('returns a path equal to "." unchanged', () => {
    const filename = '.';
    expect(normalizeStoryPath(filename)).toEqual(filename);
  });

  it('returns a path equal to ".." unchanged', () => {
    const filename = '..';
    expect(normalizeStoryPath(filename)).toEqual(filename);
  });

  it('adds "./" to a normalized relative path', () => {
    const filename = join('src', 'Comp.story.js');
    expect(normalizeStoryPath(filename)).toEqual(`.${sep}${filename}`);
  });

  it('adds "./" to a hidden folder', () => {
    const filename = join('.storybook', 'Comp.story.js');
    expect(normalizeStoryPath(filename)).toEqual(`.${sep}${filename}`);
  });

  it('adds "./" to a hidden file', () => {
    const filename = `.Comp.story.js`;
    expect(normalizeStoryPath(filename)).toEqual(`.${sep}${filename}`);
  });
});

describe('getProjectRoot', () => {
  it('should return the root directory containing a .git directory', () => {
    vi.mocked(find.up).mockImplementation((name) =>
      name === '.git' ? '/path/to/root' : undefined
    );

    expect(slash(getProjectRoot())).toBe('/path/to');
  });

  it('should return the root directory containing a .svn directory if there is no .git directory', () => {
    vi.mocked(find.up).mockImplementation((name) =>
      name === ('.svn' as any) ? '/path/to/root' : undefined
    );

    expect(slash(getProjectRoot())).toBe('/path/to');
  });

  it('should return the root directory containing a .yarn directory if there is no .git or .svn directory', () => {
    vi.mocked(find.up).mockImplementation((name) =>
      name === ('.yarn' as any) ? '/path/to/root' : undefined
    );

    expect(slash(getProjectRoot())).toBe('/path/to');
  });
});

describe('getWorkingDir', () => {
  it.each([
    ['.', process.cwd()],
    ['.storybook', process.cwd()],
    ['./.storybook', process.cwd()],
    ['packages/foo/.storybook', resolve(process.cwd(), 'packages/foo')],
    ['./apps/web/.storybook', resolve(process.cwd(), 'apps/web')],
  ])('resolves relative configDir %j to %j', (configDir, expected) => {
    expect(getWorkingDir(configDir)).toBe(expected);
  });

  it('uses the parent directory for absolute config dirs', () => {
    const configDir = resolve('/projects/foo/.storybook');
    expect(getWorkingDir(configDir)).toBe(dirname(configDir));
  });
});

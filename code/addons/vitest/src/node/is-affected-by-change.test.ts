import { describe, expect, it } from 'vitest';

import { isAffectedByChange } from './is-affected-by-change.ts';

describe('isAffectedByChange', () => {
  it('matches a native watcher path against a posix module id', () => {
    expect(
      isAffectedByChange(
        'C:\\workspace\\.storybook\\preview.ts',
        'C:/workspace/.storybook/preview.ts',
        new Set()
      )
    ).toBe(true);
  });

  it('matches a lowercase drive letter against an uppercased posix module id', () => {
    expect(
      isAffectedByChange(
        'c:\\workspace\\.storybook\\preview.ts',
        'C:/workspace/.storybook/preview.ts',
        new Set()
      )
    ).toBe(true);
  });

  it('matches a native watcher path against native dependency entries', () => {
    expect(
      isAffectedByChange(
        'C:\\workspace\\.storybook\\preview.ts',
        'C:/workspace/.storybook/other.ts',
        new Set(['C:\\workspace\\.storybook\\preview.ts'])
      )
    ).toBe(true);
  });

  it('matches posix watcher paths in posix space', () => {
    expect(
      isAffectedByChange(
        '/workspace/.storybook/preview.ts',
        '/workspace/.storybook/preview.ts',
        new Set()
      )
    ).toBe(true);
  });

  it('does not match unrelated files', () => {
    expect(
      isAffectedByChange(
        'C:\\workspace\\.storybook\\other.ts',
        'C:/workspace/.storybook/preview.ts',
        new Set(['/workspace/.storybook/main.ts'])
      )
    ).toBe(false);
  });
});

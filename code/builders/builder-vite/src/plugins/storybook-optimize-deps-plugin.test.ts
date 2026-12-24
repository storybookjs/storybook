import { isDynamicPattern } from 'tinyglobby';
import { describe, expect, it } from 'vitest';

import { escapeGlobPath, getMockRedirectIncludeEntries } from './storybook-optimize-deps-plugin.ts';

const scopedPreview = '/project/node_modules/@storybook/addon-a11y/dist/preview.js';

describe('escapeGlobPath', () => {
  it('should not modify a plain path on any Vite version', () => {
    expect(escapeGlobPath('./src/my-component/Button.stories.tsx', 6)).toBe(
      './src/my-component/Button.stories.tsx'
    );
    expect(escapeGlobPath('./src/my-component/Button.stories.tsx', 7)).toBe(
      './src/my-component/Button.stories.tsx'
    );
  });

  it('should escape every special glob character on Vite 7 and later', () => {
    expect(escapeGlobPath(scopedPreview, 7)).toBe(
      '/project/node_modules/\\@storybook/addon-a11y/dist/preview.js'
    );
    expect(escapeGlobPath('./src/(group)/[id]/{name}/*.stories.tsx', 8)).toBe(
      './src/\\(group\\)/\\[id\\]/\\{name\\}/\\*.stories.tsx'
    );
    expect(escapeGlobPath('./src/a|b/a{b/Button.stories.tsx', 7)).toBe(
      './src/a\\|b/a\\{b/Button.stories.tsx'
    );
  });

  it('should not modify paths that are not globs on Vite 6', () => {
    expect(escapeGlobPath(scopedPreview, 6)).toBe(scopedPreview);
    expect(escapeGlobPath('./src/{group}/a+b/c!d/a|b/a{b/Button.stories.tsx', 6)).toBe(
      './src/{group}/a+b/c!d/a|b/a{b/Button.stories.tsx'
    );
  });

  it('should escape paths that are globs on Vite 6', () => {
    expect(escapeGlobPath('./src/(group)/Button.stories.tsx', 6)).toBe(
      './src/\\(group\\)/Button.stories.tsx'
    );
    expect(escapeGlobPath('./src/[id]/Button.stories.tsx', 6)).toBe(
      './src/\\[id\\]/Button.stories.tsx'
    );
    expect(escapeGlobPath('./src/Button*.stories.tsx', 6)).toBe('./src/Button\\*.stories.tsx');
    expect(escapeGlobPath('./src/@(a)/Button.stories.tsx', 6)).toBe(
      './src/\\@\\(a\\)/Button.stories.tsx'
    );
  });

  it('should never return a glob on Vite 6, so Vite keeps resolving entries literally', () => {
    const paths = [
      scopedPreview,
      './src/(group)/[id]/{name}/*.stories.tsx',
      './src/[...slug]/Button.stories.tsx',
      './src/@(a)/+(b)/!(c)/Button?.stories.tsx',
      './src/a|b/a{b/Button.stories.tsx',
    ];
    for (const path of paths) {
      expect(isDynamicPattern(escapeGlobPath(path, 6))).toBe(false);
    }
  });
});

describe('getMockRedirectIncludeEntries', () => {
  it('should include only manual mock redirect paths', () => {
    expect(
      getMockRedirectIncludeEntries([
        { redirectPath: '/project/src/lib/__mocks__/db.ts' },
        { redirectPath: null },
      ])
    ).toEqual(['/project/src/lib/__mocks__/db.ts']);
  });

  it('should escape special glob characters in redirect paths', () => {
    expect(
      getMockRedirectIncludeEntries([
        { redirectPath: '/project/src/(group)/__mocks__/db.ts' },
        { redirectPath: '/project/src/[id]/__mocks__/db.ts' },
      ])
    ).toEqual([
      '/project/src/\\(group\\)/__mocks__/db.ts',
      '/project/src/\\[id\\]/__mocks__/db.ts',
    ]);
  });

  it('should dedupe redirect paths', () => {
    expect(
      getMockRedirectIncludeEntries([
        { redirectPath: '/project/src/lib/__mocks__/db.ts' },
        { redirectPath: '/project/src/lib/__mocks__/db.ts' },
      ])
    ).toEqual(['/project/src/lib/__mocks__/db.ts']);
  });
});

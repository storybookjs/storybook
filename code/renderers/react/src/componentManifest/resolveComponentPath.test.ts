import { afterEach, describe, expect, it } from 'vitest';

import path from 'pathe';

import { cleanup, createTempDir, tsconfigJSON, writeFiles } from './componentMeta/test-helpers.ts';
import { isLocalImportSpecifier, matchesTsconfigPathKey } from './resolveComponentPath.ts';
import { invalidateCache } from './utils.ts';

let tempDir: string | undefined;

afterEach(() => {
  invalidateCache();
  if (tempDir) {
    cleanup(tempDir);
    tempDir = undefined;
  }
});

describe('matchesTsconfigPathKey', () => {
  it('matches wildcard and exact keys without matching empty captures or catch-all stars', () => {
    tempDir = createTempDir('resolve-component-path-keys');
    const files = writeFiles(tempDir, {
      'tsconfig.json': tsconfigJSON({
        compilerOptions: {
          paths: {
            '*': ['./src/*'],
            '@ui/*': ['./src/ui/*'],
            '@ui-root': ['./src/ui/index.ts'],
          },
        },
      }),
      'src/Button.stories.tsx': 'export default {};',
    });

    const storyPath = files['src/Button.stories.tsx'];
    expect(matchesTsconfigPathKey('@ui/badge', storyPath)).toBe(true);
    expect(matchesTsconfigPathKey('@ui-root', storyPath)).toBe(true);
    expect(matchesTsconfigPathKey('@ui/', storyPath)).toBe(false);
    expect(matchesTsconfigPathKey('lucide-react', storyPath)).toBe(false);
  });
});

describe('isLocalImportSpecifier', () => {
  it('treats relative, alias-prefix, and absolute paths as local even without tsconfig', () => {
    tempDir = createTempDir('resolve-component-path-prefixes');
    const files = writeFiles(tempDir, {
      'src/Button.stories.tsx': 'export default {};',
    });

    const storyPath = files['src/Button.stories.tsx'];
    for (const specifier of [
      './badge',
      '../badge',
      '.',
      '~/components/badge',
      '#components/badge',
      '@/components/badge',
      '/Users/me/Badge',
      'C:/Users/me/Badge',
      'c:/users/me/badge',
      '\\\\server\\share\\Badge',
    ]) {
      expect(isLocalImportSpecifier(specifier, storyPath)).toBe(true);
      expect(isLocalImportSpecifier(specifier)).toBe(true);
    }
  });

  it('treats bare external package specifiers as non-local', () => {
    tempDir = createTempDir('resolve-component-path-packages');
    const files = writeFiles(tempDir, {
      'tsconfig.json': tsconfigJSON(),
      'src/Button.stories.tsx': 'export default {};',
    });

    const storyPath = files['src/Button.stories.tsx'];
    for (const specifier of [
      'lucide-react',
      'storybook/test',
      '@scope/ui/components',
      'ui/components',
    ]) {
      expect(isLocalImportSpecifier(specifier, storyPath)).toBe(false);
    }
  });

  it('classifies custom tsconfig paths aliases, missing configDir targets, and catch-all stars', () => {
    tempDir = createTempDir('resolve-component-path-aliases');
    const files = writeFiles(tempDir, {
      'tsconfig.base.json': JSON.stringify({
        compilerOptions: {
          paths: {
            '*': ['./src/*'],
            '@tokens/*': ['${configDir}/src/tokens/*'],
            '@ui/*': ['./src/ui/*'],
            '@ui-root': ['./src/ui/index.ts'],
          },
        },
      }),
      'tsconfig.json': JSON.stringify({
        extends: './tsconfig.base.json',
        compilerOptions: {
          jsx: 'react-jsx',
          strict: true,
        },
      }),
      'src/ui/badge.tsx': 'export const Badge = () => null;',
      'src/tokens/colors.ts': "export const TONE = 'neutral';",
      'src/Button.stories.tsx': 'export default {};',
    });

    const storyPath = files['src/Button.stories.tsx'];
    expect(isLocalImportSpecifier('@ui/badge', storyPath)).toBe(true);
    expect(isLocalImportSpecifier('@ui-root', storyPath)).toBe(true);
    expect(isLocalImportSpecifier('@tokens/colors', storyPath)).toBe(true);
    expect(isLocalImportSpecifier('@ui/', storyPath)).toBe(false);
    expect(isLocalImportSpecifier('lucide-react', storyPath)).toBe(false);
  });

  it('treats baseUrl matches as local only when a matching local file exists', () => {
    tempDir = createTempDir('resolve-component-path-baseurl');
    const files = writeFiles(tempDir, {
      'tsconfig.json': tsconfigJSON({
        compilerOptions: {
          baseUrl: './src',
        },
      }),
      'src/components/badge.tsx': 'export const Badge = () => null;',
      'src/Button.stories.tsx': 'export default {};',
    });

    const storyPath = files['src/Button.stories.tsx'];
    expect(isLocalImportSpecifier('components/badge', storyPath)).toBe(true);
    expect(isLocalImportSpecifier('date-fns/format', storyPath)).toBe(false);
  });

  it('keeps an installed workspace package as non-local even when mapped in tsconfig paths', () => {
    tempDir = createTempDir('resolve-component-path-workspace');
    const files = writeFiles(tempDir, {
      'tsconfig.json': tsconfigJSON({
        compilerOptions: {
          paths: {
            '@acme/icons': ['./packages/icons/src/index.ts'],
          },
        },
      }),
      'node_modules/@acme/icons/package.json': JSON.stringify({
        name: '@acme/icons',
        main: 'index.js',
      }),
      'node_modules/@acme/icons/index.js': 'export const Icon = () => null;',
      'packages/icons/src/index.ts': 'export const Icon = () => null;',
      'src/Button.stories.tsx': 'export default {};',
    });

    expect(isLocalImportSpecifier('@acme/icons', files['src/Button.stories.tsx'])).toBe(false);
  });

  it('resolves aliases declared in a referenced tsconfig for the story file path', () => {
    tempDir = createTempDir('resolve-component-path-references');
    const files = writeFiles(tempDir, {
      'tsconfig.json': JSON.stringify({
        files: [],
        references: [{ path: './tsconfig.app.json' }],
      }),
      'tsconfig.app.json': JSON.stringify({
        compilerOptions: {
          jsx: 'react-jsx',
          strict: true,
          paths: { '@ui/*': ['./src/ui/*'] },
        },
        include: ['src/**/*.ts', 'src/**/*.tsx'],
      }),
      'src/ui/badge.tsx': 'export const Badge = () => null;',
      'src/Button.stories.tsx': 'export default {};',
    });

    const storyPath = files['src/Button.stories.tsx'];
    expect(isLocalImportSpecifier('@ui/badge', storyPath)).toBe(true);
    expect(isLocalImportSpecifier('@ui/badge', path.dirname(storyPath))).toBe(false);
  });
});

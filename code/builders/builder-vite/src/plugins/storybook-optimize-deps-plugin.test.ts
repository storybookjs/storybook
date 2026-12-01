import type { Options } from 'storybook/internal/types';

import type { ConfigEnv, UserConfig } from 'vite';
import { describe, expect, it, vi } from 'vitest';

import {
  escapeGlobPath,
  getMockRedirectIncludeEntries,
  storybookOptimizeDepsPlugin,
} from './storybook-optimize-deps-plugin.ts';

describe('escapeGlobPath', () => {
  it('should not modify a plain path without special characters', () => {
    expect(escapeGlobPath('./src/Button.stories.tsx')).toBe('./src/Button.stories.tsx');
  });

  it('should not escape @ or + in scoped or pnpm package paths', () => {
    expect(escapeGlobPath('/project/node_modules/@storybook/addon-a11y/dist/preview.js')).toBe(
      '/project/node_modules/@storybook/addon-a11y/dist/preview.js'
    );
    expect(
      escapeGlobPath(
        '/project/node_modules/.pnpm/@storybook+addon-a11y@11.0.0/node_modules/@storybook/addon-a11y/dist/preview.js'
      )
    ).toBe(
      '/project/node_modules/.pnpm/@storybook+addon-a11y@11.0.0/node_modules/@storybook/addon-a11y/dist/preview.js'
    );
  });

  it('should only escape extglob operators when followed by parentheses or leading !', () => {
    expect(escapeGlobPath('./src/!special/Button.stories.tsx')).toBe(
      './src/!special/Button.stories.tsx'
    );
    expect(escapeGlobPath('!important/Button.stories.tsx')).toBe('\\!important/Button.stories.tsx');
    expect(escapeGlobPath('./src/@(a|b)/Button.stories.tsx')).toBe(
      './src/\\@\\(a\\|b\\)/Button.stories.tsx'
    );
    expect(escapeGlobPath('./src/+(a|b)/Button.stories.tsx')).toBe(
      './src/\\+\\(a\\|b\\)/Button.stories.tsx'
    );
    expect(escapeGlobPath('./src/!(a|b)/Button.stories.tsx')).toBe(
      './src/\\!\\(a\\|b\\)/Button.stories.tsx'
    );
  });

  it('should escape parentheses in path segments (e.g. Next.js route groups)', () => {
    expect(escapeGlobPath('./src/(group)/Button.stories.tsx')).toBe(
      './src/\\(group\\)/Button.stories.tsx'
    );
  });

  it('should escape square brackets in path segments', () => {
    expect(escapeGlobPath('./src/[id]/Button.stories.tsx')).toBe(
      './src/\\[id\\]/Button.stories.tsx'
    );
  });

  it('should escape curly braces in path segments', () => {
    expect(escapeGlobPath('./src/{group}/Button.stories.tsx')).toBe(
      './src/\\{group\\}/Button.stories.tsx'
    );
  });

  it('should escape glob wildcard characters', () => {
    expect(escapeGlobPath('./src/Button*.stories.tsx')).toBe('./src/Button\\*.stories.tsx');
    expect(escapeGlobPath('./src/Button?.stories.tsx')).toBe('./src/Button\\?.stories.tsx');
  });

  it('should escape all special glob characters together', () => {
    expect(escapeGlobPath('./src/(group)/[id]/{name}/*.stories.tsx')).toBe(
      './src/\\(group\\)/\\[id\\]/\\{name\\}/\\*.stories.tsx'
    );
  });

  it('should not modify paths that contain no special glob characters', () => {
    expect(escapeGlobPath('./src/my-component/Button.stories.tsx')).toBe(
      './src/my-component/Button.stories.tsx'
    );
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

describe('storybookOptimizeDepsPlugin', () => {
  it('keeps scoped addon preview paths unescaped while escaping glob characters in story paths', async () => {
    const storyIndexGenerator = {
      getIndex: vi.fn().mockResolvedValue({
        entries: {
          'example-button--primary': {
            importPath: './src/(group)/Button.stories.tsx',
          },
        },
      }),
    };
    const presets = {
      apply: vi.fn(async (key: string) => {
        if (key === 'optimizeViteDeps') {
          return [];
        }
        if (key === 'storyIndexGenerator') {
          return storyIndexGenerator;
        }
        if (key === 'previewAnnotations') {
          return ['/project/node_modules/@storybook/addon-a11y/dist/preview.js'];
        }
        return undefined;
      }),
    };

    const plugin = storybookOptimizeDepsPlugin({
      configDir: '/project/.storybook',
      presets: presets as unknown as Options['presets'],
    } as Options);

    expect(typeof plugin.config).toBe('function');
    const configHook = plugin.config as (
      this: void,
      config: UserConfig,
      env: ConfigEnv
    ) => Promise<UserConfig | undefined>;

    const result = await configHook({}, { command: 'serve', mode: 'development' });

    expect(result).toMatchObject({
      optimizeDeps: {
        entries: [
          './src/\\(group\\)/Button.stories.tsx',
          '/project/node_modules/@storybook/addon-a11y/dist/preview.js',
        ],
      },
    });
  });
});

import type { Options } from 'storybook/internal/types';

import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { isDynamicPattern } from 'tinyglobby';
import { resolveConfig } from 'vite';
import { describe, expect, it } from 'vitest';

import {
  escapeGlobPath,
  getMockRedirectIncludeEntries,
  storybookOptimizeDepsPlugin,
} from './storybook-optimize-deps-plugin.ts';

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

describe('storybookOptimizeDepsPlugin', () => {
  it('adds an addon include through its declared workspace config package', async () => {
    const fixture = mkdtempSync(join(tmpdir(), 'storybook-optimize-deps-'));
    const app = join(fixture, 'app');
    const shared = join(fixture, 'shared');
    const addon = join(fixture, 'addon');
    const configDir = join(app, '.storybook');
    const preset = join(addon, 'preset.js');
    const writeManifest = (directory: string, name: string, dependencies = {}) => {
      mkdirSync(directory, { recursive: true });
      writeFileSync(join(directory, 'package.json'), JSON.stringify({ name, dependencies }));
    };
    const link = (source: string, target: string) => {
      mkdirSync(dirname(target), { recursive: true });
      symlinkSync(source, target, 'junction');
    };
    try {
      writeManifest(app, 'app', { shared: 'workspace:*' });
      writeManifest(shared, 'shared', { addon: '1.0.0' });
      writeManifest(addon, 'addon');
      mkdirSync(configDir, { recursive: true });
      writeFileSync(preset, '');
      link(shared, join(app, 'node_modules', 'shared'));
      link(addon, join(shared, 'node_modules', 'addon'));
      const presetValues: Record<string, unknown> = {
        optimizeViteDeps: ['addon/blocks'],
        storyIndexGenerator: { getIndex: async () => ({ entries: {} }) },
        previewAnnotations: [],
      };
      const options = {
        configDir,
        presetsList: [{ name: preset }],
        presets: { apply: async (name: string) => presetValues[name] },
      } as unknown as Options;
      const config = await resolveConfig(
        {
          root: app,
          configFile: false,
          plugins: [storybookOptimizeDepsPlugin(options)],
          optimizeDeps: { include: ['user-dependency'] },
        },
        'serve'
      );
      expect(config.optimizeDeps.include).toContain('shared > addon/blocks');
      expect(config.optimizeDeps.include).toContain('user-dependency');
      expect(config.optimizeDeps.include).not.toContain('addon/blocks');
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });
});

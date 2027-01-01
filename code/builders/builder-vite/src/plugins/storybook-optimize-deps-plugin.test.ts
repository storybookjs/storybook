import { getPresets } from 'storybook/internal/common';
import type { Options } from 'storybook/internal/types';

import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { dirname, join, normalize } from 'pathe';

import { isDynamicPattern } from 'tinyglobby';
import { createLogger, createServer, type Plugin } from 'vite';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { escapeGlobPath, getMockRedirectIncludeEntries } from './storybook-optimize-deps-plugin.ts';
import { viteCorePlugins } from '../preset.ts';
import { pluginConfig } from '../vite-config.ts';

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
  it('prebundles shared addon entries through the regular builder preset path', async () => {
    const fixture = mkdtempSync(join(tmpdir(), 'storybook-optimize-deps-'));
    onTestFinished(() => rmSync(fixture, { recursive: true, force: true }));
    const app = join(fixture, 'app');
    const shared = join(fixture, 'shared');
    const addon = join(fixture, 'addon');
    const child = join(fixture, 'child');
    const configDir = join(app, '.storybook');
    const preset = join(addon, 'preset.js');
    const writeManifest = (directory: string, name: string, dependencies = {}) => {
      mkdirSync(directory, { recursive: true });
      writeFileSync(
        join(directory, 'package.json'),
        JSON.stringify({ name, dependencies, main: 'index.js' })
      );
    };
    const link = (source: string, target: string) => {
      mkdirSync(dirname(target), { recursive: true });
      symlinkSync(source, target, 'junction');
    };
    writeManifest(app, 'app', { shared: 'workspace:*', direct: '1.0.0' });
    writeManifest(shared, 'shared', { addon: '1.0.0' });
    writeManifest(addon, 'addon', { child: '1.0.0' });
    writeManifest(child, 'child');
    writeManifest(join(fixture, 'direct'), 'direct');
    mkdirSync(configDir, { recursive: true });
    writeFileSync(preset, '');
    writeFileSync(join(addon, 'blocks.js'), 'module.exports = { marker: "addon-blocks" };');
    writeFileSync(join(child, 'index.js'), 'module.exports = { marker: "addon-child" };');
    writeFileSync(join(fixture, 'direct', 'index.js'), 'module.exports = { marker: "direct" };');
    writeFileSync(join(app, 'entry.js'), 'export const entry = 1;');
    link(shared, join(app, 'node_modules', 'shared'));
    link(addon, join(shared, 'node_modules', 'addon'));
    link(child, join(addon, 'node_modules', 'child'));
    link(join(fixture, 'direct'), join(app, 'node_modules', 'direct'));

    const options = {
      configDir,
      configType: 'DEVELOPMENT',
      packageJson: {},
    } as Options;
    const presetConfigs = [
      { type: 'virtual', name: 'builder', viteCorePlugins },
      {
        type: 'virtual',
        name: preset,
        optimizeViteDeps: ['addon/blocks', 'addon > child'],
        storyIndexGenerator: { getIndex: async () => ({ entries: {} }) },
        previewAnnotations: [],
      },
    ];
    options.presets = await getPresets(presetConfigs, options);
    const plugins = (await pluginConfig(options))
      .flat()
      .filter(
        (plugin): plugin is Plugin =>
          !!plugin &&
          typeof plugin === 'object' &&
          'name' in plugin &&
          plugin.name === 'storybook:optimize-deps-plugin'
      );
    expect(plugins).toHaveLength(1);
    const logger = createLogger();
    const warn = vi.spyOn(logger, 'warn');
    const warnOnce = vi.spyOn(logger, 'warnOnce');
    const server = await createServer({
      root: app,
      configFile: false,
      cacheDir: join(fixture, 'cache'),
      plugins,
      customLogger: logger,
      optimizeDeps: { entries: ['entry.js'], include: ['direct'] },
      server: { middlewareMode: true, watch: null, ws: false },
    });
    try {
      const optimizer = server.environments.client.depsOptimizer!;
      await optimizer.scanProcessing;
      await expect
        .poll(() => Object.keys(optimizer.metadata.optimized).length, { timeout: 5000 })
        .toBe(3);
      const optimized = optimizer.metadata.optimized;
      expect(normalize(realpathSync(optimized['shared > addon/blocks'].src!))).toBe(
        normalize(realpathSync(join(addon, 'blocks.js')))
      );
      expect(normalize(realpathSync(optimized['shared > addon > child'].src!))).toBe(
        normalize(realpathSync(join(child, 'index.js')))
      );
      expect(normalize(realpathSync(optimized.direct.src!))).toBe(
        normalize(realpathSync(join(fixture, 'direct', 'index.js')))
      );
      expect(
        [...warn.mock.calls, ...warnOnce.mock.calls].map(([message]) => message).join(' ')
      ).not.toContain('Failed to resolve dependency');
    } finally {
      await server.close();
    }
  }, 30000);
});

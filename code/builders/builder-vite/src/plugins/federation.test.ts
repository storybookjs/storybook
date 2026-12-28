import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { Options } from 'storybook/internal/types';

import { build } from 'vite';

import { consumerFederationPlugin } from './federation.ts';

describe('Vite static federation', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(import.meta.dirname, '.consumer-'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({ dependencies: { '@example/ui': '^1.0.0' } })
    );
    const pkg = join(root, 'node_modules', '@example', 'ui');
    await mkdir(pkg, { recursive: true });
    await writeFile(
      join(pkg, 'package.json'),
      JSON.stringify({
        name: '@example/ui',
        version: '1.0.0',
        peerDependencies: { '@example/hooks': '^2', '@example/optional': '*' },
        peerDependenciesMeta: { '@example/optional': { optional: true } },
        type: 'module',
        exports: './index.js',
      })
    );
    const hooks = join(root, 'node_modules', '@example', 'hooks');
    await mkdir(hooks);
    await writeFile(
      join(hooks, 'package.json'),
      JSON.stringify({
        name: '@example/hooks',
        version: '2.1.0',
        type: 'module',
        exports: './index.js',
      })
    );
    await writeFile(join(hooks, 'index.js'), "export const label = 'original label';");
    await writeFile(
      join(pkg, 'index.js'),
      "import './styles.css'; export {label} from '@example/hooks';"
    );
    await writeFile(join(pkg, 'styles.css'), 'button{color:red}');
    await writeFile(
      join(root, 'iframe.html'),
      '<html><head></head><body><script type="module" src="./app.js"></script></body></html>'
    );
    await writeFile(
      join(root, 'app.js'),
      "import {label} from '@example/ui';document.title=label;"
    );
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  async function compile(enabled: boolean, react = true) {
    const presets = {
      experimental_federationFacades: react
        ? ['react', 'react/jsx-runtime', 'react-dom/client']
        : [],
      features: { experimental_federation: enabled, docgenServer: true },
      federation: { dependencies: ['@example/ui'], shared: react ? [] : ['@example/hooks/client'] },
    };
    const plugin = await consumerFederationPlugin({
      features: presets.features,
      configType: 'PRODUCTION',
      presets: { apply: (key: keyof typeof presets) => presets[key] },
    } as unknown as Options);
    await build({
      plugins: [plugin],
      root,
      base: './',
      configFile: false,
      logLevel: 'silent',
      build: { rollupOptions: { input: join(root, 'iframe.html') } },
    });
    return readFile(join(root, 'dist/iframe.html'), 'utf8');
  }

  it('keeps the normal bundled preview when disabled', async () => {
    expect(await compile(false)).not.toContain('importmap');
    await expect(readFile(join(root, 'dist/manifests/federation.json'))).rejects.toMatchObject({
      code: 'ENOENT',
    });
  });

  it('maps external imports to local assets before the preview starts and retains dependency styles', async () => {
    const html = await compile(true);
    const script = html.match(/<script type="importmap" id="storybook-importmap">(.+?)<\/script>/);
    expect(script).toBeTruthy();
    expect(script!.index).toBeLessThan(html.indexOf('type="module"'));
    const { imports } = JSON.parse(script![1]);
    expect(Object.keys(imports)).toEqual(
      expect.arrayContaining(['@example/ui', 'react', 'react/jsx-runtime', 'react-dom/client'])
    );
    expect(imports['@example/hooks']).toBeTruthy();
    expect(imports).not.toHaveProperty('@example/optional');
    for (const path of Object.values<string>(imports)) {
      expect(await readFile(join(root, 'dist', path), 'utf8')).toBeTruthy();
    }
    const css = html.match(/href="([^"]+\.css)"/);
    expect(await readFile(join(root, 'dist', css![1]), 'utf8')).toContain('button');
    const manifest = JSON.parse(
      await readFile(join(root, 'dist/manifests/federation.json'), 'utf8')
    );
    expect(manifest).toMatchObject({
      version: 1,
      dependencies: { '@example/ui': { version: '1.0.0', range: '^1.0.0' } },
      shared: { react: expect.any(String), '@example/hooks': '2.1.0' },
    });
  });

  it('shares explicit ESM subpaths without pulling in another renderer', async () => {
    const dir = join(root, 'node_modules/@example/hooks');
    await writeFile(
      join(dir, 'package.json'),
      JSON.stringify({
        name: '@example/hooks',
        version: '2.1.0',
        type: 'module',
        exports: { '.': './index.js', './client': './client.js' },
      })
    );
    await writeFile(join(dir, 'client.js'), 'export const client = true;');
    const html = await compile(true, false);
    expect(html).toContain('"@example/hooks/client"');
    const manifest = JSON.parse(
      await readFile(join(root, 'dist/manifests/federation.json'), 'utf8')
    );
    expect(manifest.shared).toEqual({
      '@example/hooks': '2.1.0',
      '@example/hooks/client': '2.1.0',
    });
  });

  it('identifies missing required peers', async () => {
    await rm(join(root, 'node_modules', '@example', 'hooks'), { recursive: true });
    await expect(compile(true)).rejects.toThrow(
      'Cannot resolve shared peer "@example/hooks" of "@example/ui"'
    );
  });

  it('rejects a named import absent from the standalone module', async () => {
    await writeFile(
      join(root, 'app.js'),
      "import {missing} from '@example/ui';document.title=missing;"
    );
    await expect(compile(true)).rejects.toThrow(/does not expose "missing"/);
  });

  it('rejects a dependency that has no external import in the consumer', async () => {
    await writeFile(join(root, 'app.js'), "document.title='no dependency'");
    await expect(compile(true)).rejects.toThrow(/No external import found/);
  });
});

import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { validateFederationProvider } from 'storybook/internal/core-server';
import type { Options } from 'storybook/internal/types';

import { build, parseAst } from 'vite';

import { consumerFederationPlugin, createBindingReader } from './federation.ts';

describe('emitted federation imports', () => {
  it('uses available metadata and parses a chunk only once for all missing packages', () => {
    const parse = vi.fn((code: string) => parseAst(code));
    const read = createBindingReader(parse);
    const chunk = {
      importedBindings: { known: ['Button'] },
      code: `
        import theme, { palette as colors } from 'ui/theme';
        export { Button as Primary, 'icon-name' as icon } from 'ui/components';
        import 'ui/styles';
      `,
    };
    expect(read(chunk, 'known')).toEqual(['Button']);
    expect(parse).not.toHaveBeenCalled();
    expect(read(chunk, 'ui/theme')).toEqual(['default', 'palette']);
    expect(read(chunk, 'ui/components')).toEqual(['Button', 'icon-name']);
    expect(read(chunk, 'ui/styles')).toEqual([]);
    expect(read(chunk, 'unknown')).toEqual(['*']);
    expect(parse).toHaveBeenCalledTimes(1);
  });

  it('retains known names alongside namespace imports and wildcard re-exports', () => {
    const read = createBindingReader(parseAst);
    const chunk = {
      code: `
      import * as ui from 'ui';
      import { Button } from 'ui';
      export * from 'ui/theme';
      export * as other from 'ui/other';
    `,
    };
    expect(read(chunk, 'ui')).toEqual(['*', 'Button']);
    expect(read(chunk, 'ui/theme')).toEqual(['*']);
    expect(read(chunk, 'ui/other')).toEqual(['*']);
  });
});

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

  async function compile(enabled: boolean, react = true, dependencies = ['@example/ui']) {
    const presets = {
      experimental_federationFacades: react
        ? ['react', 'react/jsx-runtime', 'react-dom/client']
        : [],
      features: { experimental_federation: enabled, docgenServer: true },
      federation: { dependencies, shared: react ? [] : ['@example/hooks/client'] },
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
      dependencies: { '@example/ui': { version: '1.0.0', range: '^1.0.0', imports: ['label'] } },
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

  it('exposes only configured subpaths and reads the owning package range', async () => {
    const dir = join(root, 'node_modules/@example/ui');
    await writeFile(
      join(dir, 'package.json'),
      JSON.stringify({
        name: '@example/ui',
        version: '1.0.0',
        type: 'module',
        exports: {
          './buttons': './buttons.js',
          './tokens': './tokens.js',
          './other': './other.js',
        },
      })
    );
    for (const name of ['buttons', 'tokens', 'other']) {
      await writeFile(join(dir, name + '.js'), 'export const ' + name + ' = "ok";');
    }
    await writeFile(
      join(root, 'app.js'),
      `
      import {buttons} from '@example/ui/buttons';
      import {tokens} from '@example/ui/tokens';
      import {other} from '@example/ui/other';
      document.title=buttons+tokens+other;
    `
    );
    const dependencies = ['@example/ui/buttons', '@example/ui/tokens'];
    const html = await compile(true, true, dependencies);
    for (const name of dependencies) expect(html).toContain('"' + name + '"');
    expect(html).not.toContain('"@example/ui/other"');
    const manifest = JSON.parse(
      await readFile(join(root, 'dist/manifests/federation.json'), 'utf8')
    );
    expect(manifest.dependencies).toEqual(
      Object.fromEntries(
        dependencies.map((name) => [
          name,
          { version: '1.0.0', range: '^1.0.0', imports: [name.split('/').at(-1)] },
        ])
      )
    );
  });

  it.each([
    ['catalog:', 'catalog:\n  "@example/ui": ^1.2.3', '^1.2.3'],
    ['catalog:ui', 'catalogs:\n  ui:\n    "@example/ui": 2', '2'],
    ['catalog:missing', 'catalog: {}', undefined],
    ['workspace:*', '', '1.0.0'],
    ['workspace:^', '', '^1.0.0'],
    ['workspace:~', '', '~1.0.0'],
    ['workspace:2', '', '2'],
    ['workspace:../other', '', undefined],
  ])('looks up %s relative to the consumer', async (range, yaml, expected) => {
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({ dependencies: { '@example/ui': range } })
    );
    await writeFile(join(root, 'pnpm-workspace.yaml'), yaml);
    await compile(true);
    const manifest = JSON.parse(
      await readFile(join(root, 'dist/manifests/federation.json'), 'utf8')
    );
    expect(manifest.dependencies['@example/ui'].range).toBe(expected);
    const warning = validateFederationProvider(
      {
        name: '@example/ui',
        version: '1.5.0',
        exports: ['label'],
        files: new Map(),
        requirements: {},
      },
      manifest
    );
    if (['2', '1.0.0', '~1.0.0'].includes(expected ?? ''))
      expect(warning).toContain('previewing 1.5.0');
    else expect(warning).toBeUndefined();
  });

  it.each(['@example/ui/../other', 'ui//button', 'ui/', './ui', '@example/ui/*'])(
    'rejects %s as an exact import',
    async (name) => {
      await expect(compile(true, true, [name])).rejects.toThrow(/Expected a replaceable package/);
    }
  );

  it('collects default and named imports across chunks without recording local aliases', async () => {
    await writeFile(
      join(root, 'node_modules/@example/ui/index.js'),
      'export default 1; export const label = 2; export const unused = 3;'
    );
    await writeFile(
      join(root, 'app.js'),
      `import item from '@example/ui'; document.title=item; import('./lazy.js');`
    );
    await writeFile(
      join(root, 'lazy.js'),
      `import {label as alias} from '@example/ui'; document.title=alias;`
    );
    await compile(true);
    const manifest = JSON.parse(
      await readFile(join(root, 'dist/manifests/federation.json'), 'utf8')
    );
    expect(manifest.dependencies['@example/ui'].imports).toEqual(['default', 'label']);
  });

  it.each([
    "import * as ui from '@example/ui'; window.ui = ui;",
    "window.ui = import('@example/ui');",
  ])('flags unverified module access in %s', async (source) => {
    await writeFile(join(root, 'app.js'), source);
    await compile(true);
    const manifest = JSON.parse(
      await readFile(join(root, 'dist/manifests/federation.json'), 'utf8')
    );
    expect(manifest.dependencies['@example/ui'].imports).toEqual(['*']);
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

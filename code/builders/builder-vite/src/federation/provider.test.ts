import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

import { buildFederationProvider, watchFederationProvider } from './provider.ts';
import { logger } from 'storybook/internal/node-logger';
import { validateFederationProvider } from 'storybook/internal/core-server';

describe('Vite federation provider', () => {
  let root: string;
  const options = () => ({ root, features: { experimental_federation: true } });
  const consumer = {
    version: 1,
    dependencies: { ui: { version: '1.0.0', range: '^1', imports: ['Button'] } },
    shared: { react: '19.0.0', 'react-dom': '19.0.0', 'react/jsx-runtime': '19.0.0' },
  };
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'provider-test-'));
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'ui',
        version: '2.0.0',
        exports: { '.': { import: './index.jsx' }, './styles.css': './base.css' },
        peerDependencies: { react: '^19', optional: '^2' },
        peerDependenciesMeta: { optional: { optional: true } },
      })
    );
    await writeFile(join(root, 'base.css'), 'button { color: blue }');
    await writeFile(join(root, 'index.jsx'), 'export const Button=()=> <button>Original</button>');
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it.each(['exports', 'style'])(
    'requires opt-in for release CSS declared via %s',
    async (field) => {
      const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
      if (field === 'style') {
        delete pkg.exports['./styles.css'];
        pkg.style = './base.css';
        await writeFile(join(root, 'package.json'), JSON.stringify(pkg));
      }
      const log = vi.spyOn(logger, 'info').mockImplementation(() => {});
      try {
        await writeFile(join(root, 'index.jsx'), "import './source.css'; export const Button = 1;");
        await writeFile(join(root, 'source.css'), '.source { color: red }');
        const inferred = await buildFederationProvider(options());
        expect(inferred.files.get('overlay.css')).toContain('.source');
        expect(inferred.files.get('overlay.css')).not.toContain('button');
        expect(log).toHaveBeenCalledWith(
          expect.stringContaining('federation.provides["ui"].styles')
        );
        log.mockClear();
        const explicit = await buildFederationProvider({
          ...options(),
          federation: { provides: { ui: { styles: './base.css' } } },
        });
        expect(explicit.files.get('overlay.css')).toContain('.source');
        expect(explicit.files.get('overlay.css')).toContain('button');
        expect(log).not.toHaveBeenCalled();
      } finally {
        log.mockRestore();
      }
    }
  );

  it('resolves an exact export without inheriting the root stylesheet', async () => {
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'ui',
        version: '2.0.0',
        exports: { './buttons': { import: './index.jsx' }, './styles.css': './base.css' },
        peerDependencies: { react: '^19' },
      })
    );
    const result = await buildFederationProvider({ ...options(), specifier: 'ui/buttons' });
    expect(result.name).toBe('ui/buttons');
    expect(result.files.has('overlay.css')).toBe(false);
    expect(result.files.get('index.js')).toContain('Original');
    await expect(
      buildFederationProvider({ ...options(), specifier: 'ui/missing' })
    ).rejects.toThrow('ui/missing');
  });

  it.each([
    ['catalog:runtime', '^19'],
    ['workspace:^', '^19.1.0'],
    ['workspace:>=18', '>=18'],
  ])('resolves provider peer %s for the root and JSX runtime', async (declared, expected) => {
    await writeFile(join(root, 'pnpm-workspace.yaml'), 'catalogs:\n  runtime:\n    react: ^19');
    await mkdir(join(root, 'node_modules/react'), { recursive: true });
    await writeFile(
      join(root, 'node_modules/react/package.json'),
      JSON.stringify({ name: 'react', version: '19.1.0', exports: {} })
    );
    const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
    pkg.peerDependencies.react = declared;
    pkg.peerDependencies.optional = 'catalog:missing';
    await writeFile(join(root, 'package.json'), JSON.stringify(pkg));
    const provider = await buildFederationProvider(options());
    expect(provider.requirements).toEqual({ react: expected, 'react/jsx-runtime': expected });
  });

  it('does not relax an unresolved required catalog peer', async () => {
    const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
    pkg.peerDependencies.react = 'catalog:missing';
    await writeFile(join(root, 'package.json'), JSON.stringify(pkg));
    await expect(buildFederationProvider(options())).rejects.toThrow(
      'Cannot resolve required peer react@catalog:missing'
    );
  });

  it('requires the experimental flag', async () => {
    await expect(buildFederationProvider({ root })).rejects.toThrow('experimental_federation');
  });

  it('infers the entry and checks each consumer independently, including JSX subpaths', async () => {
    const provider = await buildFederationProvider(options());
    expect(provider.files.has('overlay.css')).toBe(false);
    expect(provider.files.get('index.js')).toContain('react/jsx-runtime');
    expect(validateFederationProvider(provider, consumer)).toContain('previewing 2.0.0');
    expect(() =>
      validateFederationProvider(provider, {
        ...consumer,
        shared: { ...consumer.shared, react: '18.0.0' },
      })
    ).toThrow('react@^19');
    expect(() =>
      validateFederationProvider(provider, {
        ...consumer,
        shared: { react: '19.0.0', 'react-dom': '19.0.0' },
      })
    ).toThrow('react/jsx-runtime');
    expect(() => validateFederationProvider(provider, { ...consumer, dependencies: {} })).toThrow(
      'opt into'
    );
  });

  it('checks known imports even when part of the consumer cannot be verified', async () => {
    const provider = await buildFederationProvider(options());
    expect(provider.exports).toEqual(['Button']);
    const check = (imports?: string[]) =>
      validateFederationProvider(provider, {
        ...consumer,
        dependencies: { ui: { version: '2.0.0', imports } },
      });
    expect(check()).toContain('Cannot verify exports');
    expect(check(['*', 'Button'])).toContain('Cannot verify namespace');
    expect(check(['Button'])).toBeUndefined();
    expect(() => check(['*', 'Button', 'default', 'Icon'])).toThrow(
      'missing required exports: default, Icon'
    );
  });

  it('uses provider JSX settings without inheriting release outputs or the manager development runtime', async () => {
    await writeFile(
      join(root, 'vite.config.mjs'),
      "export default {esbuild:{jsx:'automatic',jsxImportSource:'preact'},build:{outDir:'release'}}"
    );
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({
        name: 'ui',
        version: '2.0.0',
        main: 'index.jsx',
        peerDependencies: { preact: '^10' },
      })
    );
    const provider = await buildFederationProvider(options());
    expect(provider.requirements).toEqual({ preact: '^10', 'preact/jsx-runtime': '^10' });
    expect(provider.files.get('index.js')).toContain('preact/jsx-runtime');
  });

  it('uses explicit entry and styles and requires imported optional peers', async () => {
    await writeFile(join(root, 'source.js'), "export {value} from 'optional/subpath'");
    await writeFile(join(root, 'style.css'), 'button { color: red }');
    const provider = await buildFederationProvider({
      ...options(),
      federation: { provides: { ui: { entry: 'source.js', styles: 'style.css' } } },
    });
    expect(provider.files.get('overlay.css')).toContain('red');
    expect(() => validateFederationProvider(provider, consumer)).toThrow('optional/subpath');
  });

  it('revalidates live package versions, peers and entry points after manifest edits', async () => {
    const path = join(root, 'package.json');
    const pkg = JSON.parse(await readFile(path, 'utf8'));
    const ready = vi.fn();
    const failed = vi.fn();
    const close = await watchFederationProvider(options(), ready, failed);
    const latest = () => ready.mock.calls.at(-1)?.[0];
    const save = () => writeFile(path, JSON.stringify(pkg));
    try {
      await vi.waitFor(() => expect(latest()?.version).toBe('2.0.0'), { timeout: 5000 });
      pkg.version = '1.1.0';
      await save();
      await vi.waitFor(() => expect(latest()?.version).toBe('1.1.0'), { timeout: 5000 });
      expect(validateFederationProvider(latest(), consumer)).toBeUndefined();
      pkg.peerDependencies.icons = '^3';
      await save();
      await vi.waitFor(
        () => expect(() => validateFederationProvider(latest(), consumer)).toThrow('icons@^3'),
        { timeout: 5000 }
      );
      await writeFile(path, '{');
      await vi.waitFor(() => expect(failed).toHaveBeenCalled(), { timeout: 5000 });
      pkg.peerDependenciesMeta.icons = { optional: true };
      pkg.exports['.'] = './next.js';
      await writeFile(join(root, 'next.js'), "export const Button='NewEntry'");
      await save();
      await vi.waitFor(() => expect(latest()?.files.get('index.js')).toContain('NewEntry'), {
        timeout: 5000,
      });
      expect(validateFederationProvider(latest(), consumer)).toBeUndefined();
    } finally {
      await close();
    }
  }, 30000);

  it('publishes successful JS and CSS revisions and recovers from a broken edit', async () => {
    const css = join(root, 'style.css');
    const entry = join(root, 'index.jsx');
    await writeFile(css, 'button { color: red }');
    const ready = vi.fn();
    const failed = vi.fn();
    const close = await watchFederationProvider(
      { ...options(), federation: { provides: { ui: { styles: 'style.css' } } } },
      ready,
      failed
    );
    try {
      const latest = () => ready.mock.calls.at(-1)?.[0].files;
      await vi.waitFor(() => expect(latest()?.get('overlay.css')).toContain('red'), {
        timeout: 5000,
      });
      await writeFile(css, 'button { color: green }');
      await vi.waitFor(() => expect(latest()?.get('overlay.css')).toContain('green'), {
        timeout: 5000,
      });
      const previous = latest();
      await writeFile(entry, 'export const Button = (');
      await vi.waitFor(() => expect(failed).toHaveBeenCalled(), { timeout: 5000 });
      expect(latest()).toBe(previous);
      await writeFile(entry, "export const Button = 'Recovered'");
      await vi.waitFor(() => expect(latest()?.get('index.js')).toContain('Recovered'), {
        timeout: 5000,
      });
    } finally {
      await close();
    }
  }, 25000);
});

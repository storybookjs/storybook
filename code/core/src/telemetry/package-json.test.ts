import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getActualPackageJson, getActualPackageVersion } from './package-json.ts';

vi.mock(import('node:module'), async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, createRequire: vi.fn(actual.createRequire) };
});

describe('getActualPackageJson', () => {
  let projectDir: string;

  const addPackage = (name: string, packageJson: Record<string, unknown>) => {
    const packageDir = join(projectDir, 'node_modules', name);
    mkdirSync(packageDir, { recursive: true });
    writeFileSync(join(packageDir, 'package.json'), JSON.stringify({ name, ...packageJson }));
  };

  beforeEach(() => {
    projectDir = mkdtempSync(join(tmpdir(), 'sb-telemetry-package-json-'));
    vi.spyOn(process, 'cwd').mockReturnValue(projectDir);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete (process.versions as Record<string, string>).pnp;
    rmSync(projectDir, { recursive: true, force: true });
  });

  it('resolves the version installed for the project in the current working directory', async () => {
    // this module's own dependency tree also contains react — the project's copy must win
    addPackage('react', { version: '0.0.0-project' });

    await expect(getActualPackageVersion('react')).resolves.toEqual({
      name: 'react',
      version: '0.0.0-project',
    });
  });

  it('resolves scoped packages', async () => {
    addPackage('@angular/core', { version: '14.3.0' });

    await expect(getActualPackageJson('@angular/core')).resolves.toMatchObject({
      name: '@angular/core',
      version: '14.3.0',
    });
  });

  it('resolves packages whose exports map does not expose package.json', async () => {
    addPackage('esm-only', {
      version: '1.2.3',
      exports: { '.': { import: './index.mjs' } },
    });

    await expect(getActualPackageJson('esm-only')).resolves.toMatchObject({
      name: 'esm-only',
      version: '1.2.3',
    });
  });

  it('returns a null version for packages that are not installed', async () => {
    await expect(getActualPackageVersion('not-installed')).resolves.toEqual({
      name: 'not-installed',
      version: null,
    });
  });

  it('strips a UTF-8 BOM from package.json files', async () => {
    const packageDir = join(projectDir, 'node_modules', 'bom-pkg');
    mkdirSync(packageDir, { recursive: true });
    writeFileSync(
      join(packageDir, 'package.json'),
      `\uFEFF${JSON.stringify({ name: 'bom-pkg', version: '2.0.0' })}`
    );

    await expect(getActualPackageVersion('bom-pkg')).resolves.toEqual({
      name: 'bom-pkg',
      version: '2.0.0',
    });
  });

  it('reads the package root manifest, not a nested one next to the entry file', async () => {
    addPackage('nested-manifest', {
      version: '4.5.6',
      exports: { '.': { require: './dist/cjs/index.js' } },
    });
    const entryDir = join(projectDir, 'node_modules', 'nested-manifest', 'dist', 'cjs');
    mkdirSync(entryDir, { recursive: true });
    writeFileSync(join(entryDir, 'index.js'), 'module.exports = {};');
    writeFileSync(join(entryDir, 'package.json'), JSON.stringify({ type: 'commonjs' }));

    await expect(getActualPackageVersion('nested-manifest')).resolves.toEqual({
      name: 'nested-manifest',
      version: '4.5.6',
    });
  });

  it('prefers the Yarn PnP resolution over a stray node_modules directory', async () => {
    addPackage('react', { version: '0.0.0-stray' });
    const pnpPackageDir = join(projectDir, '.yarn', 'unplugged', 'react');
    mkdirSync(pnpPackageDir, { recursive: true });
    writeFileSync(
      join(pnpPackageDir, 'package.json'),
      JSON.stringify({ name: 'react', version: '0.0.0-pnp' })
    );
    Object.defineProperty(process.versions, 'pnp', { value: '3', configurable: true });
    vi.mocked(createRequire).mockReturnValueOnce({
      resolve: () => join(pnpPackageDir, 'package.json'),
    } as unknown as NodeJS.Require);

    await expect(getActualPackageVersion('react')).resolves.toEqual({
      name: 'react',
      version: '0.0.0-pnp',
    });
  });
});

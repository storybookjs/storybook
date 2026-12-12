// Resolves real packages of the monorepo: a bare specifier goes through Node's own resolver, which
// memfs cannot stand in for.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { resolve as resolveNative } from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import type { Options } from 'storybook/internal/types';

import { dirname, relative, resolve } from 'pathe';

import {
  TypeScriptMissingForDocgenError,
  TypeScriptWithoutCompilerApiError,
} from '../../server-errors.ts';
import {
  getTypeScriptForDocgenError,
  getDocgenTypeScriptOptions,
  isTypeScriptReadyForDocgen,
  readTypeScriptPackageForDocgen,
} from './typescript-for-docgen.ts';

const configDir = import.meta.dirname;
const nativePackageDir = dirname(
  createRequire(import.meta.url).resolve('typescript-native/package.json')
);
const BOTH_APIS = ['compiler', 'native'] as const;

const presetsWith = (typescript: object) =>
  ({ apply: async () => typescript }) as unknown as Options['presets'];

describe('getDocgenTypeScriptOptions', () => {
  it('is empty when the main config sets no docgen options', async () => {
    await expect(
      getDocgenTypeScriptOptions({ configDir, presets: presetsWith({}) })
    ).resolves.toEqual({ typeScriptSpecifier: undefined, tsconfig: undefined });
  });

  it('pairs the docgenSpecifier with the config directory it resolves from', async () => {
    await expect(
      getDocgenTypeScriptOptions({
        configDir,
        presets: presetsWith({ docgenSpecifier: '@typescript/native' }),
      })
    ).resolves.toMatchObject({
      typeScriptSpecifier: { specifier: '@typescript/native', configDir },
    });
  });

  it('resolves the docgenTsconfig from the config directory', async () => {
    await expect(
      getDocgenTypeScriptOptions({
        configDir,
        presets: presetsWith({ docgenTsconfig: '../tsconfig.docgen.json' }),
      })
    ).resolves.toMatchObject({ tsconfig: resolve(configDir, '../tsconfig.docgen.json') });
  });

  it('passes the preview file of the config directory', async () => {
    const dir = mkdtempSync(resolve(tmpdir(), 'sb-docgen-preview-'));
    const previewFile = resolveNative(dir, 'preview.ts');
    writeFileSync(previewFile, 'export default {};\n');
    try {
      await expect(
        getDocgenTypeScriptOptions({ configDir: dir, presets: presetsWith({}) })
      ).resolves.toMatchObject({ previewFile });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('passes the stories entries as patterns relative to the working directory', async () => {
    const presets = {
      apply: async (key: string) => (key === 'stories' ? ['../src/**/*.sb.tsx'] : {}),
    } as unknown as Options['presets'];
    const { storyFiles } = await getDocgenTypeScriptOptions({ configDir, presets });

    expect(storyFiles?.workingDir).toBe(process.cwd());
    expect(
      storyFiles?.patterns.some((pattern) =>
        new RegExp(pattern).test(
          `./${relative(process.cwd(), resolve(configDir, '../src/Button.sb.tsx'))}`
        )
      )
    ).toBe(true);
  });

  it.each([
    ['auto', { tsconfig: undefined, programRoots: undefined }],
    ['full', { tsconfig: undefined, programRoots: 'full' }],
  ])("maps '%s' to programRoots instead of resolving it as a path", async (value, expected) => {
    await expect(
      getDocgenTypeScriptOptions({ configDir, presets: presetsWith({ docgenTsconfig: value }) })
    ).resolves.toMatchObject(expected);
  });
});

describe('readTypeScriptPackageForDocgen', () => {
  it.each([
    ['a package name', 'typescript-native'],
    ['a path relative to the config directory', relative(configDir, nativePackageDir)],
    ['an absolute path', nativePackageDir],
    ['a file URL', pathToFileURL(nativePackageDir).href],
  ])('reads TypeScript 7.1 from %s', (_kind, specifier) => {
    expect(readTypeScriptPackageForDocgen({ specifier, configDir })).toMatchObject({
      version: expect.stringMatching(/^7\.1\./),
      packageDir: nativePackageDir,
      exports: expect.objectContaining({ './sync': expect.any(String) }),
    });
  });

  it('reads a TypeScript 6 package without exports', () => {
    expect(readTypeScriptPackageForDocgen({ specifier: 'typescript', configDir })).toMatchObject({
      version: expect.stringMatching(/^6\./),
      exports: undefined,
    });
  });

  it.each([
    ['a package that is not installed', '@typescript/not-installed'],
    ['a subpath of a package', 'typescript-native/sync'],
  ])('names the option when the specifier is %s', (_kind, specifier) => {
    expect(() => readTypeScriptPackageForDocgen({ specifier, configDir })).toThrow(
      TypeScriptMissingForDocgenError
    );
    expect(() => readTypeScriptPackageForDocgen({ specifier, configDir })).toThrow(
      new TypeScriptMissingForDocgenError({ specifier }).message
    );
  });
});

describe('getTypeScriptForDocgenError with a docgenSpecifier', () => {
  const resolveNothing = () => {
    throw new Error('the `typescript` package must not be read when a specifier is set');
  };

  it('accepts TypeScript 7.1 at the specifier for docgen that supports the native API', () => {
    expect(
      getTypeScriptForDocgenError(resolveNothing, {
        apis: BOTH_APIS,
        typeScriptSpecifier: { specifier: 'typescript-native', configDir },
      })
    ).toBeUndefined();
  });

  it('names the option when the package at the specifier has no usable API', () => {
    const error = getTypeScriptForDocgenError(resolveNothing, {
      apis: ['compiler'],
      typeScriptSpecifier: { specifier: 'typescript-native', configDir },
    });

    expect(error).toBeInstanceOf(TypeScriptWithoutCompilerApiError);
    expect(error?.message).toContain('`typescript.docgenSpecifier`');
  });

  it('reports a specifier that names no package', () => {
    expect(
      getTypeScriptForDocgenError(resolveNothing, {
        apis: BOTH_APIS,
        typeScriptSpecifier: { specifier: '@typescript/not-installed', configDir },
      })
    ).toBeInstanceOf(TypeScriptMissingForDocgenError);
  });
});

describe('isTypeScriptReadyForDocgen', () => {
  const resolveTypeScript6 = (specifier: string) =>
    pathToFileURL(createRequire(import.meta.url).resolve(specifier)).href;
  const options = {
    configDir,
    presets: presetsWith({ docgenSpecifier: 'typescript-native' }),
  };

  it('checks the package the docgenSpecifier names for docgen on the native API', async () => {
    await expect(
      isTypeScriptReadyForDocgen(resolveTypeScript6, options, { apis: ['native'] })
    ).resolves.toBe(true);
  });

  it('checks `typescript` for docgen on the compiler API alone', async () => {
    await expect(
      isTypeScriptReadyForDocgen(resolveTypeScript6, options, { apis: ['compiler'] })
    ).resolves.toBe(true);
  });
});

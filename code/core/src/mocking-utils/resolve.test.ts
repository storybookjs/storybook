import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { findMockRedirect } from './redirect.ts';
import { getIsExternal, isExternal, resolveMock } from './resolve.ts';

let root: string;
let previewConfigPath: string;
let workspacePackageDir: string;
let scopedWorkspacePackageDir: string;

// Package resolution follows real node_modules links and package.json exports, which memfs cannot serve.
const writePackage = (packageDir: string, name: string) => {
  mkdirSync(join(packageDir, 'dist'), { recursive: true });
  writeFileSync(
    join(packageDir, 'package.json'),
    JSON.stringify({
      name,
      type: 'module',
      exports: {
        '.': {
          require: './dist/index.cjs',
          import: './dist/index.js',
        },
      },
      main: './dist/index.cjs',
      module: './dist/index.js',
    })
  );
  writeFileSync(join(packageDir, 'dist', 'index.js'), 'export const value = "esm";\n');
  writeFileSync(join(packageDir, 'dist', 'index.cjs'), 'exports.value = "cjs";\n');
};

const createProject = () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'sb-mock-resolve-')));
  previewConfigPath = join(root, '.storybook', 'preview.ts');
  workspacePackageDir = join(root, 'packages', 'workspace-pkg');
  scopedWorkspacePackageDir = join(root, 'packages', 'scoped-pkg');

  mkdirSync(join(root, '.storybook'), { recursive: true });
  mkdirSync(join(root, 'node_modules', '@fixture'), { recursive: true });
  mkdirSync(join(root, '__mocks__', '@fixture'), { recursive: true });
  writeFileSync(previewConfigPath, 'export default {};\n');
  writeFileSync(join(root, '.storybook', 'local.ts'), 'export const local = true;\n');
  writeFileSync(
    join(root, '__mocks__', 'workspace-pkg.ts'),
    'export const value = "workspace-mock";\n'
  );
  writeFileSync(
    join(root, '__mocks__', '@fixture', 'scoped-pkg.ts'),
    'export const value = "scoped-mock";\n'
  );

  writePackage(join(root, 'node_modules', 'registry-pkg'), 'registry-pkg');
  writePackage(workspacePackageDir, 'workspace-pkg');
  writePackage(scopedWorkspacePackageDir, '@fixture/scoped-pkg');

  symlinkSync(workspacePackageDir, join(root, 'node_modules', 'workspace-pkg'), 'junction');
  symlinkSync(
    scopedWorkspacePackageDir,
    join(root, 'node_modules', '@fixture', 'scoped-pkg'),
    'junction'
  );
};

beforeEach(() => {
  createProject();
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('getIsExternal', () => {
  it('returns true for a package installed under node_modules', () => {
    expect(getIsExternal('registry-pkg', root)).toBe(true);
  });

  it('returns true for a linked workspace package', () => {
    expect(getIsExternal('workspace-pkg', root)).toBe(true);
    expect(getIsExternal('@fixture/scoped-pkg', root)).toBe(true);
  });

  it('returns false for a relative mock path', () => {
    expect(getIsExternal('./local.ts', root)).toBe(false);
  });

  it('returns false for a Node builtin', () => {
    expect(getIsExternal('fs', root)).toBe(false);
    expect(getIsExternal('node:fs', root)).toBe(false);
  });
});

describe('isExternal', () => {
  it('returns true for a package installed under node_modules', () => {
    expect(isExternal('registry-pkg', root)).toBe(true);
  });

  it('returns true for a linked workspace package', () => {
    expect(isExternal('workspace-pkg', root)).toBe(true);
    expect(isExternal('@fixture/scoped-pkg', root)).toBe(true);
  });

  it('returns false for a relative mock path', () => {
    expect(isExternal('./local.ts', root)).toBe(false);
  });

  it('returns false for a Node builtin', () => {
    expect(isExternal('fs', root)).toBe(false);
    expect(isExternal('node:fs', root)).toBe(false);
  });
});

describe('resolveMock', () => {
  it('resolves a published dual package to its ESM entry', () => {
    const { absolutePath } = resolveMock('registry-pkg', root, previewConfigPath, () => null);

    expect(realpathSync(absolutePath)).toBe(
      resolve(root, 'node_modules', 'registry-pkg', 'dist', 'index.js')
    );
  });

  it('resolves a linked workspace dual package to its ESM entry', () => {
    const { absolutePath } = resolveMock('workspace-pkg', root, previewConfigPath, () => null);
    const { absolutePath: scopedAbsolutePath } = resolveMock(
      '@fixture/scoped-pkg',
      root,
      previewConfigPath,
      () => null
    );

    expect(realpathSync(absolutePath)).toBe(resolve(workspacePackageDir, 'dist', 'index.js'));
    expect(realpathSync(scopedAbsolutePath)).toBe(
      resolve(scopedWorkspacePackageDir, 'dist', 'index.js')
    );
  });

  it('resolves a relative mock from the preview directory', () => {
    const { absolutePath } = resolveMock('./local.ts', root, previewConfigPath, () => null);

    expect(realpathSync(absolutePath)).toBe(resolve(root, '.storybook', 'local.ts'));
  });

  it('redirects a linked workspace package mock from the root __mocks__ folder', () => {
    const { redirectPath } = resolveMock(
      'workspace-pkg',
      root,
      previewConfigPath,
      findMockRedirect
    );
    const { redirectPath: scopedRedirectPath } = resolveMock(
      '@fixture/scoped-pkg',
      root,
      previewConfigPath,
      findMockRedirect
    );

    expect(redirectPath && resolve(redirectPath)).toBe(
      resolve(root, '__mocks__', 'workspace-pkg.ts')
    );
    expect(scopedRedirectPath && resolve(scopedRedirectPath)).toBe(
      resolve(root, '__mocks__', '@fixture', 'scoped-pkg.ts')
    );
  });
});

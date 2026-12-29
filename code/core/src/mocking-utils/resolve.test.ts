import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { getIsExternal, isExternal, resolveMock } from './resolve.ts';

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

describe('mock module resolution', () => {
  let root: string;
  let previewConfigPath: string;
  let workspacePackageDir: string;
  let scopedWorkspacePackageDir: string;

  beforeAll(() => {
    // Node's resolver realpaths workspace links, so this fixture uses a real directory tree.
    root = realpathSync(mkdtempSync(join(tmpdir(), 'sb-mock-resolve-')));
    previewConfigPath = join(root, '.storybook', 'preview.ts');
    workspacePackageDir = join(root, 'packages', 'workspace-pkg');
    scopedWorkspacePackageDir = join(root, 'packages', 'scoped-pkg');

    mkdirSync(join(root, '.storybook'), { recursive: true });
    mkdirSync(join(root, 'node_modules', '@fixture'), { recursive: true });
    writeFileSync(previewConfigPath, 'export default {};\n');
    writeFileSync(join(root, '.storybook', 'local.ts'), 'export const local = true;\n');

    writePackage(join(root, 'node_modules', 'registry-pkg'), 'registry-pkg');
    writePackage(workspacePackageDir, 'workspace-pkg');
    writePackage(scopedWorkspacePackageDir, '@fixture/scoped-pkg');

    symlinkSync(workspacePackageDir, join(root, 'node_modules', 'workspace-pkg'), 'dir');
    symlinkSync(
      scopedWorkspacePackageDir,
      join(root, 'node_modules', '@fixture', 'scoped-pkg'),
      'dir'
    );
  });

  afterAll(() => rmSync(root, { recursive: true, force: true }));

  const resolveFixtureMock = (path: string) =>
    resolveMock(path, root, previewConfigPath, () => null);

  it('treats a published package under node_modules as external', () => {
    expect(getIsExternal('registry-pkg', root)).toBe(true);
    expect(isExternal('registry-pkg', root)).toBe(true);
  });

  it('resolves a published dual package to its ESM entry', () => {
    const { absolutePath } = resolveFixtureMock('registry-pkg');

    expect(realpathSync(absolutePath)).toBe(
      resolve(root, 'node_modules', 'registry-pkg', 'dist', 'index.js')
    );
  });

  it('treats a linked workspace package as external', () => {
    expect(getIsExternal('workspace-pkg', root)).toBe(true);
    expect(isExternal('workspace-pkg', root)).toBe(true);
    expect(getIsExternal('@fixture/scoped-pkg', root)).toBe(true);
    expect(isExternal('@fixture/scoped-pkg', root)).toBe(true);
  });

  it('resolves a linked workspace dual package to its ESM entry', () => {
    const { absolutePath } = resolveFixtureMock('workspace-pkg');
    const { absolutePath: scopedAbsolutePath } = resolveFixtureMock('@fixture/scoped-pkg');

    expect(realpathSync(absolutePath)).toBe(resolve(workspacePackageDir, 'dist', 'index.js'));
    expect(realpathSync(scopedAbsolutePath)).toBe(
      resolve(scopedWorkspacePackageDir, 'dist', 'index.js')
    );
  });

  it('keeps relative mocks local', () => {
    expect(getIsExternal('./local.ts', root)).toBe(false);
    expect(isExternal('./local.ts', root)).toBe(false);

    const { absolutePath } = resolveFixtureMock('./local.ts');
    expect(realpathSync(absolutePath)).toBe(resolve(root, '.storybook', 'local.ts'));
  });

  it('does not treat Node builtins as external packages', () => {
    expect(getIsExternal('fs', root)).toBe(false);
    expect(isExternal('fs', root)).toBe(false);
    expect(getIsExternal('node:fs', root)).toBe(false);
    expect(isExternal('node:fs', root)).toBe(false);
  });

  it('looks up workspace package __mocks__ by package specifier', () => {
    const findMockRedirect = vi.fn(() => null);

    resolveMock('workspace-pkg', root, previewConfigPath, findMockRedirect);

    expect(findMockRedirect).toHaveBeenCalledWith(
      root,
      expect.stringContaining('index.js'),
      'workspace-pkg'
    );
  });
});

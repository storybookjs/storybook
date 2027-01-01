import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'pathe';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { logger } from 'storybook/internal/node-logger';

import * as find from 'empathic/find';
import { fs as memfs, vol } from 'memfs';

import { executeCommandSync } from '../utils/command.ts';
import { getProjectRoot } from '../utils/paths.ts';
import { JsPackageManager } from './JsPackageManager.ts';
import { PNPMProxy } from './PNPMProxy.ts';

vi.mock('node:fs', { spy: true });
vi.mock('../utils/command.ts', { spy: true });
vi.mock('empathic/find', { spy: true });
vi.mock('../utils/paths.ts', { spy: true });
vi.mock('storybook/internal/node-logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  prompt: { getPreferredStdio: vi.fn(() => 'inherit') },
}));

const WORKSPACE_YAML = '/root/pnpm-workspace.yaml';

const writtenYaml = () => vol.toJSON()[WORKSPACE_YAML] as string;

const FOUR_SPACE_YAML = `packages:
    - "apps/*"

catalog:
    # Storybook
    "@storybook/react-vite": ^10.6.1
    storybook: ^10.6.1
`;

describe('PNPMProxy catalogs', () => {
  let pnpmProxy: PNPMProxy;

  beforeEach(() => {
    // Restore the real fs so the proxy can be constructed, then redirect fs to memfs.
    vi.mocked(readFileSync).mockReset();
    vi.mocked(writeFileSync).mockReset();
    pnpmProxy = new PNPMProxy();
    vol.reset();
    vi.mocked(readFileSync).mockImplementation(memfs.readFileSync as typeof readFileSync);
    vi.mocked(writeFileSync).mockImplementation(memfs.writeFileSync as typeof writeFileSync);
    vi.mocked(getProjectRoot).mockReturnValue('/root');
    vi.mocked(find.up).mockReturnValue(WORKSPACE_YAML);
    // Drive the version resolution through controllable inputs.
    vi.spyOn(pnpmProxy, 'getInstalledVersion').mockResolvedValue(null);
    vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({});
  });

  describe('getOverrideSources', () => {
    const PACKAGE_JSON_SOURCE = {
      path: '/root/package.json',
      field: 'overrides',
      overrides: { react: '18.0.0' },
    };

    beforeEach(() => {
      vi.spyOn(JsPackageManager.prototype, 'getOverrideSources').mockReturnValue([
        PACKAGE_JSON_SOURCE,
      ]);
    });

    it('keeps the package.json sources when there is no workspace file', () => {
      vi.mocked(find.up).mockReturnValue(undefined);

      expect(pnpmProxy.getOverrideSources()).toEqual([PACKAGE_JSON_SOURCE]);
    });

    it.each([
      { name: 'without overrides', yaml: 'packages:\n  - apps/*\n', expected: [] },
      {
        name: 'with overrides, reading bare numeric pins as strings',
        yaml: 'overrides:\n  storybook: 10\n  "a>@storybook/addon-docs": ~10.5.3\n',
        expected: [
          {
            path: WORKSPACE_YAML,
            field: 'overrides',
            overrides: { storybook: '10', 'a>@storybook/addon-docs': '~10.5.3' },
          },
        ],
      },
    ])('adds a workspace file $name', ({ yaml, expected }) => {
      vol.fromJSON({ [WORKSPACE_YAML]: yaml });

      expect(pnpmProxy.getOverrideSources()).toEqual([PACKAGE_JSON_SOURCE, ...expected]);
    });
  });

  describe('getDeclaredVersionSpecifier', () => {
    it('prefers the installed version and does not read the catalog', async () => {
      vi.spyOn(pnpmProxy, 'getInstalledVersion').mockResolvedValue('4.1.9');
      vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({ vitest: 'catalog:' });

      await expect(pnpmProxy.getDeclaredVersionSpecifier('vitest')).resolves.toBe('4.1.9');
      expect(readFileSync).not.toHaveBeenCalledWith(WORKSPACE_YAML, expect.anything());
    });

    it('reads the default catalog when declared as "catalog:" and not installed', async () => {
      vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({ vitest: 'catalog:' });
      vol.fromJSON({ [WORKSPACE_YAML]: 'catalog:\n  vitest: ^3.2.0\n' });

      await expect(pnpmProxy.getDeclaredVersionSpecifier('vitest')).resolves.toBe('^3.2.0');
    });

    it('reads a default catalog defined under `catalogs.default`', async () => {
      vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({ vitest: 'catalog:' });
      vol.fromJSON({ [WORKSPACE_YAML]: 'catalogs:\n  default:\n    vitest: ^3.2.0\n' });

      await expect(pnpmProxy.getDeclaredVersionSpecifier('vitest')).resolves.toBe('^3.2.0');
    });

    it('reads a named catalog for "catalog:<name>"', async () => {
      vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({ vitest: 'catalog:testing' });
      vol.fromJSON({ [WORKSPACE_YAML]: 'catalogs:\n  testing:\n    vitest: ^3.2.0\n' });

      await expect(pnpmProxy.getDeclaredVersionSpecifier('vitest')).resolves.toBe('^3.2.0');
    });

    it('reads a bare numeric catalog pin that YAML parses as a number', async () => {
      vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({ vitest: 'catalog:' });
      vol.fromJSON({ [WORKSPACE_YAML]: 'catalog:\n  vitest: 4\n' });

      await expect(pnpmProxy.getDeclaredVersionSpecifier('vitest')).resolves.toBe('4');
    });

    it('falls back to a plain declared semver range when not a catalog and not installed', async () => {
      vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({ vitest: '^3.2.0' });

      await expect(pnpmProxy.getDeclaredVersionSpecifier('vitest')).resolves.toBe('^3.2.0');
    });

    it('falls back to the range of an npm: alias of the same package', async () => {
      vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({ vitest: 'npm:vitest@^3.2.0' });

      await expect(pnpmProxy.getDeclaredVersionSpecifier('vitest')).resolves.toBe('^3.2.0');
    });

    it('returns null for a non-semver, non-catalog specifier', async () => {
      vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({ vitest: 'workspace:*' });

      await expect(pnpmProxy.getDeclaredVersionSpecifier('vitest')).resolves.toBeNull();
    });

    it('returns null when the catalog entry is missing', async () => {
      vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({ vitest: 'catalog:' });
      vol.fromJSON({ [WORKSPACE_YAML]: 'catalog:\n  react: ^18.0.0\n' });

      await expect(pnpmProxy.getDeclaredVersionSpecifier('vitest')).resolves.toBeNull();
    });

    it('returns null when there is no workspace file', async () => {
      vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({ vitest: 'catalog:' });
      vi.mocked(find.up).mockReturnValue(undefined);

      await expect(pnpmProxy.getDeclaredVersionSpecifier('vitest')).resolves.toBeNull();
    });
  });

  describe('writeCatalogUpgrades', () => {
    it('keeps an exact prerelease exact when the catalog used a range', () => {
      vol.fromJSON({ [WORKSPACE_YAML]: 'catalog:\n  storybook: ^10.6.0\n' });

      const result = pnpmProxy.writeCatalogUpgrades(['storybook@11.0.0-alpha.6'], {
        storybook: 'catalog:',
      });

      expect(result).toEqual([]);
      expect(writtenYaml()).toContain('storybook: 11.0.0-alpha.6');
    });

    it('keeps the catalog range style for a stable version', () => {
      vol.fromJSON({ [WORKSPACE_YAML]: 'catalog:\n  storybook: ^10.6.0\n' });

      pnpmProxy.writeCatalogUpgrades(['storybook@11.0.0'], { storybook: 'catalog:' });

      expect(writtenYaml()).toContain('storybook: ^11.0.0');
    });

    it('does not prepend a range modifier to URL specifiers such as pkg.pr.new', () => {
      vol.fromJSON({
        [WORKSPACE_YAML]:
          'catalogs:\n  storybook:\n    storybook: ^10.5.10\n    "@storybook/vue3-vite": ~10.5.10\n',
      });

      const remaining = pnpmProxy.writeCatalogUpgrades(
        [
          'storybook@https://pkg.pr.new/storybook@f9e865bbbaeadec2b9424fd816043e2c9bda7de6',
          '@storybook/vue3-vite@https://pkg.pr.new/@storybook/vue3-vite@f9e865bbbaeadec2b9424fd816043e2c9bda7de6',
        ],
        {
          storybook: 'catalog:storybook',
          '@storybook/vue3-vite': 'catalog:storybook',
        }
      );

      expect(remaining).toEqual([]);
      expect(writtenYaml()).toBe(
        [
          'catalogs:',
          '  storybook:',
          '    storybook: https://pkg.pr.new/storybook@f9e865bbbaeadec2b9424fd816043e2c9bda7de6',
          '    "@storybook/vue3-vite": https://pkg.pr.new/@storybook/vue3-vite@f9e865bbbaeadec2b9424fd816043e2c9bda7de6',
          '',
        ].join('\n')
      );
    });
  });

  describe('applyVersionToRelatedPackages', () => {
    it('pins directly when the anchor is not declared through a catalog', () => {
      vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({ vitest: '^3.2.0' });

      const result = pnpmProxy.applyVersionToRelatedPackages(
        ['@vitest/coverage-v8', '@vitest/browser'],
        '3.2.0',
        'vitest'
      );

      expect(result).toEqual(['@vitest/coverage-v8@3.2.0', '@vitest/browser@3.2.0']);
      expect(writeFileSync).not.toHaveBeenCalled();
    });

    it('registers entries and returns catalog references for a default-catalog anchor', () => {
      vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({ vitest: 'catalog:' });
      vol.fromJSON({ [WORKSPACE_YAML]: '# my workspace\ncatalog:\n  vitest: ^3.2.0 # pinned\n' });

      const result = pnpmProxy.applyVersionToRelatedPackages(
        ['@vitest/coverage-v8', '@vitest/browser'],
        '^3.2.0',
        'vitest'
      );

      expect(result).toEqual(['@vitest/coverage-v8@catalog:', '@vitest/browser@catalog:']);
      expect(writtenYaml()).toContain('# my workspace');
      expect(writtenYaml()).toContain('vitest: ^3.2.0 # pinned');
      expect(writtenYaml()).toContain('"@vitest/coverage-v8": ^3.2.0');
      expect(writtenYaml()).toContain('"@vitest/browser": ^3.2.0');
    });

    it('writes into `catalogs.default` when the default catalog is defined there', () => {
      vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({ vitest: 'catalog:' });
      vol.fromJSON({ [WORKSPACE_YAML]: 'catalogs:\n  default:\n    vitest: ^3.2.0\n' });

      const result = pnpmProxy.applyVersionToRelatedPackages(
        ['@vitest/coverage-v8'],
        '^3.2.0',
        'vitest'
      );

      expect(result).toEqual(['@vitest/coverage-v8@catalog:']);
      expect(writtenYaml()).toContain('"@vitest/coverage-v8": ^3.2.0');
      // Defining both `catalog` and `catalogs.default` is a pnpm config error.
      expect(writtenYaml()).not.toMatch(/^catalog:/m);
    });

    it('writes into a named catalog', () => {
      vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({ vitest: 'catalog:testing' });
      vol.fromJSON({ [WORKSPACE_YAML]: 'packages:\n  - packages/*\n' });

      const result = pnpmProxy.applyVersionToRelatedPackages(
        ['@vitest/coverage-v8'],
        '^3.2.0',
        'vitest'
      );

      expect(result).toEqual(['@vitest/coverage-v8@catalog:testing']);
      expect(writtenYaml()).toContain('catalogs:');
      expect(writtenYaml()).toContain('testing:');
      expect(writtenYaml()).toContain('"@vitest/coverage-v8": ^3.2.0');
    });

    it('adds the catalog entry with the same version range and indentation as the anchor', () => {
      vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({ vitest: 'catalog:' });
      vol.fromJSON({ [WORKSPACE_YAML]: 'catalog:\n    vitest: ^3.2.0\n' });

      // 3.2.4 is the installed version; the catalog entry should keep the user's range style.
      pnpmProxy.applyVersionToRelatedPackages(['@vitest/coverage-v8'], '3.2.4', 'vitest');

      expect(writtenYaml()).toBe(
        ['catalog:', '    vitest: ^3.2.0', '    "@vitest/coverage-v8": ^3.2.0', ''].join('\n')
      );
    });

    it('does not override an entry the user already pinned', () => {
      vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({ vitest: 'catalog:' });
      vol.fromJSON({ [WORKSPACE_YAML]: 'catalog:\n  "@vitest/coverage-v8": ^3.0.0\n' });

      const result = pnpmProxy.applyVersionToRelatedPackages(
        ['@vitest/coverage-v8'],
        '^3.2.0',
        'vitest'
      );

      // The entry already resolves, so nothing is written and the reference is still used.
      expect(result).toEqual(['@vitest/coverage-v8@catalog:']);
      expect(writeFileSync).not.toHaveBeenCalled();
    });

    it('falls back to direct pins when there is no workspace file', () => {
      vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({ vitest: 'catalog:' });
      vi.mocked(find.up).mockReturnValue(undefined);

      const result = pnpmProxy.applyVersionToRelatedPackages(
        ['@vitest/coverage-v8'],
        '^3.2.0',
        'vitest'
      );

      // An unregistered `catalog:` reference would fail install, so pin directly instead.
      expect(result).toEqual(['@vitest/coverage-v8@^3.2.0']);
      expect(writeFileSync).not.toHaveBeenCalled();
    });

    it('falls back to direct pins when the workspace file is malformed', () => {
      vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({ vitest: 'catalog:' });
      vol.fromJSON({ [WORKSPACE_YAML]: 'catalog: [\n' });

      const result = pnpmProxy.applyVersionToRelatedPackages(
        ['@vitest/coverage-v8'],
        '^3.2.0',
        'vitest'
      );

      expect(result).toEqual(['@vitest/coverage-v8@^3.2.0']);
      expect(writeFileSync).not.toHaveBeenCalled();
    });

    it('falls back to direct pins when the workspace file cannot be written', () => {
      vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({ vitest: 'catalog:' });
      vol.fromJSON({ [WORKSPACE_YAML]: 'catalog:\n  vitest: ^3.2.0\n' });
      vi.mocked(writeFileSync).mockImplementation(() => {
        throw new Error('EACCES: permission denied');
      });

      const result = pnpmProxy.applyVersionToRelatedPackages(
        ['@vitest/coverage-v8'],
        '^3.2.0',
        'vitest'
      );

      expect(result).toEqual(['@vitest/coverage-v8@^3.2.0']);
    });
  });

  describe('writeCatalogUpgrades', () => {
    it('upgrades catalog entries in place and leaves only direct dependencies to package.json', () => {
      vol.fromJSON({
        [WORKSPACE_YAML]:
          '# Storybook\ncatalog:\n  storybook: ^10.3.6\ncatalogs:\n  sb:\n    "@storybook/react-vite": 10.3.6\n',
      });

      const remaining = pnpmProxy.writeCatalogUpgrades(
        ['storybook@11.0.0', '@storybook/react-vite@11.0.0', '@storybook/addon-docs@^11.0.0'],
        {
          storybook: 'catalog:',
          '@storybook/react-vite': 'catalog:sb',
          '@storybook/addon-docs': '^10.3.6',
        }
      );

      expect(remaining).toEqual(['@storybook/addon-docs@^11.0.0']);
      expect(writtenYaml()).toBe(
        '# Storybook\ncatalog:\n  storybook: ^11.0.0\ncatalogs:\n  sb:\n    "@storybook/react-vite": 11.0.0\n'
      );
    });

    it('changes only the upgraded entries of a workspace file indented by four spaces', () => {
      vol.fromJSON({ [WORKSPACE_YAML]: FOUR_SPACE_YAML });

      pnpmProxy.writeCatalogUpgrades(['storybook@11.0.0', '@storybook/react-vite@11.0.0'], {
        storybook: 'catalog:',
        '@storybook/react-vite': 'catalog:',
      });

      expect(writtenYaml()).toBe(FOUR_SPACE_YAML.replaceAll('^10.6.1', '^11.0.0'));
    });

    it('keeps two spaces when the only deeper indentation is a tab before a comment', () => {
      const yaml = 'catalog:\n  storybook: ^10.6.1\n\t# one\n\t# two\n\t# three\npackages: []\n';
      vol.fromJSON({ [WORKSPACE_YAML]: yaml });

      pnpmProxy.writeCatalogUpgrades(['storybook@11.0.0'], { storybook: 'catalog:' });

      expect(writtenYaml()).toContain('catalog:\n  storybook: ^11.0.0\n');
    });
  });

  describe('upgradeDeclaredDependency', () => {
    const PACKAGE_JSON = '/root/packages/app/package.json';

    it('upgrades the catalog entry and keeps the catalog reference in package.json', () => {
      vol.fromJSON({
        [WORKSPACE_YAML]: 'catalog:\n  typescript: ~7.0.2\n',
        [PACKAGE_JSON]: '{\n  "devDependencies": {\n    "typescript": "catalog:"\n  }\n}\n',
      });
      JsPackageManager.packageJsonCache.clear();
      pnpmProxy.packageJsonPaths = [PACKAGE_JSON];

      pnpmProxy.upgradeDeclaredDependency('typescript@^7.1', '7.0.2');

      expect(writtenYaml()).toBe('catalog:\n  typescript: ^7.1\n');
      expect(vol.toJSON()[PACKAGE_JSON]).toContain('"typescript": "catalog:"');
    });

    it('leaves a catalog entry that the installed version does not satisfy alone', () => {
      const ROOT_PACKAGE_JSON = '/root/package.json';
      vol.fromJSON({
        [WORKSPACE_YAML]: 'catalog:\n  typescript: ^6.0.3\n',
        [ROOT_PACKAGE_JSON]: '{\n  "devDependencies": {\n    "typescript": "catalog:"\n  }\n}\n',
        [PACKAGE_JSON]: '{\n  "devDependencies": {\n    "typescript": "~7.0.2"\n  }\n}\n',
      });
      JsPackageManager.packageJsonCache.clear();
      pnpmProxy.packageJsonPaths = [PACKAGE_JSON, ROOT_PACKAGE_JSON];

      pnpmProxy.upgradeDeclaredDependency('typescript@^7.1', '7.0.2');

      expect(writtenYaml()).toBe('catalog:\n  typescript: ^6.0.3\n');
      expect(vol.toJSON()[ROOT_PACKAGE_JSON]).toContain('"typescript": "catalog:"');
      expect(vol.toJSON()[PACKAGE_JSON]).toContain('"typescript": "^7.1"');
    });
  });

  describe('allowStorybookBuildScripts', () => {
    const allowBuildScripts = () => (pnpmProxy as any).allowStorybookBuildScripts();
    // The package.json being installed lives below the workspace root, on memfs.
    const PROJECT_DIR = '/root/packages/app';
    const createdYaml = () => join(PROJECT_DIR, 'pnpm-workspace.yaml');

    beforeEach(() => {
      vi.mocked(executeCommandSync).mockReturnValue('11.0.0');
      vi.spyOn(pnpmProxy, 'primaryPackageJson', 'get').mockReturnValue({
        operationDir: PROJECT_DIR,
        packageJson: { dependencies: {}, devDependencies: {}, peerDependencies: {} },
      } as any);
      vol.mkdirSync(PROJECT_DIR, { recursive: true });
    });

    it('creates pnpm-workspace.yaml next to the package.json when no workspace file exists', () => {
      vi.mocked(find.up).mockReturnValue(undefined);

      allowBuildScripts();

      expect(vol.toJSON()).toEqual({ [createdYaml()]: 'allowBuilds:\n  esbuild: true\n' });
    });

    it('edits the workspace file found up the tree instead of creating one next to package.json', () => {
      vol.fromJSON({ [WORKSPACE_YAML]: '# ws\npackages:\n  - "packages/*"\n' });

      allowBuildScripts();

      expect(writtenYaml()).toBe(
        '# ws\npackages:\n  - "packages/*"\nallowBuilds:\n  esbuild: true\n'
      );
      expect(vol.toJSON()[createdYaml()]).toBeUndefined();
    });

    it.each([
      ['a workspace with a catalog', FOUR_SPACE_YAML],
      ['a workspace with only a packages list', 'packages:\n    - "apps/*"\n'],
    ])('adds `allowBuilds` with the indentation of %s', (_, yaml) => {
      vol.fromJSON({ [WORKSPACE_YAML]: yaml });

      allowBuildScripts();

      expect(writtenYaml()).toBe(`${yaml}allowBuilds:\n    esbuild: true\n`);
    });

    it('does not create a workspace file for readers that only look up catalogs', async () => {
      vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({ vitest: 'catalog:' });
      vi.mocked(find.up).mockReturnValue(undefined);

      await expect(pnpmProxy.getDeclaredVersionSpecifier('vitest')).resolves.toBeNull();

      expect(vol.toJSON()[createdYaml()]).toBeUndefined();
      expect(writeFileSync).not.toHaveBeenCalled();
    });

    it('warns and writes nothing when the workspace file is malformed', () => {
      vol.fromJSON({ [WORKSPACE_YAML]: 'allowBuilds: [\n' });

      allowBuildScripts();

      expect(writtenYaml()).toBe('allowBuilds: [\n');
      expect(writeFileSync).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('Could not allow build scripts of esbuild')
      );
    });

    it('fills in an `allowBuilds:` key that was left empty', () => {
      vol.fromJSON({ [WORKSPACE_YAML]: 'packages:\n  - "packages/*"\nallowBuilds:\n' });

      allowBuildScripts();

      expect(writtenYaml()).toBe('packages:\n  - "packages/*"\nallowBuilds:\n  esbuild: true\n');
    });

    it('warns instead of throwing when `allowBuilds` holds something other than a map', () => {
      vol.fromJSON({ [WORKSPACE_YAML]: 'allowBuilds: [esbuild]\n' });

      expect(allowBuildScripts).not.toThrow();
      expect(writeFileSync).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining(
          'Could not allow build scripts of esbuild in /root/pnpm-workspace.yaml'
        )
      );
    });

    it('warns instead of throwing when the workspace file cannot be written', () => {
      vol.fromJSON({ [WORKSPACE_YAML]: 'packages:\n  - "packages/*"\n' });
      vi.mocked(writeFileSync).mockImplementation(() => {
        throw new Error('EACCES: permission denied');
      });

      expect(allowBuildScripts).not.toThrow();
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('in /root/pnpm-workspace.yaml: Error: EACCES')
      );
    });
  });

  describe('allowStorybookBuildScripts', () => {
    const allowBuildScripts = () => (pnpmProxy as any).allowStorybookBuildScripts();
    // The package.json being installed lives below the workspace root, on memfs.
    const PROJECT_DIR = '/root/packages/app';
    const createdYaml = () => join(PROJECT_DIR, 'pnpm-workspace.yaml');

    beforeEach(() => {
      vi.mocked(executeCommandSync).mockReturnValue('11.0.0');
      vi.spyOn(pnpmProxy, 'primaryPackageJson', 'get').mockReturnValue({
        operationDir: PROJECT_DIR,
        packageJson: { dependencies: {}, devDependencies: {}, peerDependencies: {} },
      } as any);
      vol.mkdirSync(PROJECT_DIR, { recursive: true });
    });

    it('creates pnpm-workspace.yaml next to the package.json when no workspace file exists', () => {
      vi.mocked(find.up).mockReturnValue(undefined);

      allowBuildScripts();

      expect(vol.toJSON()).toEqual({ [createdYaml()]: 'allowBuilds:\n  esbuild: true\n' });
    });

    it('edits the workspace file found up the tree instead of creating one next to package.json', () => {
      vol.fromJSON({ [WORKSPACE_YAML]: '# ws\npackages:\n  - "packages/*"\n' });

      allowBuildScripts();

      expect(writtenYaml()).toBe(
        '# ws\npackages:\n  - "packages/*"\nallowBuilds:\n  esbuild: true\n'
      );
      expect(vol.toJSON()[createdYaml()]).toBeUndefined();
    });

    it('does not create a workspace file for readers that only look up catalogs', async () => {
      vi.spyOn(pnpmProxy, 'getAllDependencies').mockReturnValue({ vitest: 'catalog:' });
      vi.mocked(find.up).mockReturnValue(undefined);

      await expect(pnpmProxy.getDeclaredVersionSpecifier('vitest')).resolves.toBeNull();

      expect(vol.toJSON()[createdYaml()]).toBeUndefined();
      expect(writeFileSync).not.toHaveBeenCalled();
    });

    it('warns and writes nothing when the workspace file is malformed', () => {
      vol.fromJSON({ [WORKSPACE_YAML]: 'allowBuilds: [\n' });

      allowBuildScripts();

      expect(writtenYaml()).toBe('allowBuilds: [\n');
      expect(writeFileSync).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('Could not allow build scripts of esbuild')
      );
    });

    it('fills in an `allowBuilds:` key that was left empty', () => {
      vol.fromJSON({ [WORKSPACE_YAML]: 'packages:\n  - "packages/*"\nallowBuilds:\n' });

      allowBuildScripts();

      expect(writtenYaml()).toBe('packages:\n  - "packages/*"\nallowBuilds:\n  esbuild: true\n');
    });

    it('warns instead of throwing when `allowBuilds` holds something other than a map', () => {
      vol.fromJSON({ [WORKSPACE_YAML]: 'allowBuilds: [esbuild]\n' });

      expect(allowBuildScripts).not.toThrow();
      expect(writeFileSync).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining(
          'Could not allow build scripts of esbuild in /root/pnpm-workspace.yaml'
        )
      );
    });

    it('warns instead of throwing when the workspace file cannot be written', () => {
      vol.fromJSON({ [WORKSPACE_YAML]: 'packages:\n  - "packages/*"\n' });
      vi.mocked(writeFileSync).mockImplementation(() => {
        throw new Error('EACCES: permission denied');
      });

      expect(allowBuildScripts).not.toThrow();
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('in /root/pnpm-workspace.yaml: Error: EACCES')
      );
    });
  });
});

import { readFileSync } from 'node:fs';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { JsPackageManager, PackageManagerName } from 'storybook/internal/common';
import type { StorybookConfigRaw } from 'storybook/internal/types';

import { fs as memoryFs, vol } from 'memfs';
import { join, resolve } from 'pathe';

import { getDoctorDiagnostics } from './index.ts';
import { DiagnosticType } from './types.ts';

vi.mock('node:fs', { spy: true });
vi.mock('tinyglobby', async (importOriginal) =>
  (await import('../__test__/memfs-tinyglobby.ts')).memfsTinyglobby(importOriginal)
);

const commandNames: Record<PackageManagerName, string> = {
  [PackageManagerName.NPM]: 'npm',
  [PackageManagerName.PNPM]: 'pnpm',
  [PackageManagerName.YARN1]: 'yarn',
  [PackageManagerName.YARN2]: 'yarn',
  [PackageManagerName.BUN]: 'bun',
};

describe('getDoctorDiagnostics outdated workspace packages check', () => {
  const root = resolve('/repo');

  const writeFile = (path: string, content: string) => {
    memoryFs.mkdirSync(join(path, '..'), { recursive: true });
    memoryFs.writeFileSync(path, content);
  };

  const writePackageJson = (dir: string, packageJson: object) =>
    writeFile(join(root, dir, 'package.json'), JSON.stringify(packageJson, null, 2));

  const outdatedWorkspaceDiagnostics = async ({
    projectDir = 'storybook',
    packageManagerType = PackageManagerName.NPM,
    storybookVersion = '11.0.0-rc.3',
  }: {
    projectDir?: string;
    packageManagerType?: PackageManagerName;
    storybookVersion?: string;
  } = {}) => {
    const results = await getDoctorDiagnostics({
      configDir: join(root, projectDir, '.storybook'),
      packageManager: {
        type: packageManagerType,
        getCommandName: () => commandNames[packageManagerType],
        getRemoteRunCommand: (args: string[]) => `npx ${args.join(' ')}`,
        packageJsonPaths: [join(root, projectDir, 'package.json'), join(root, 'package.json')],
        getAllDependencies: () => ({ storybook: '^11.0.0-rc.3' }),
        findInstallations: async () => undefined,
        getOverrideSources: () => [],
      } as unknown as JsPackageManager,
      storybookVersion,
      mainConfig: {} as StorybookConfigRaw,
    });
    return results.filter(({ type }) => type === DiagnosticType.OUTDATED_WORKSPACE_PACKAGES);
  };

  const writeOutdatedPlaywrightWorkspace = () =>
    writePackageJson('test/playwright', {
      name: 'playwright-storybook',
      devDependencies: {
        '@playwright/test': '^1.65.0',
        '@storybook/react-vite': '^10.6.6',
        storybook: '^10.6.6',
      },
    });

  beforeEach(() => {
    vol.reset();
    vi.mocked(readFileSync).mockImplementation(memoryFs.readFileSync as typeof readFileSync);
    JsPackageManager.packageJsonCache.clear();
    writePackageJson('.', {
      name: 'root',
      private: true,
      workspaces: ['storybook', 'test/*', '!test/own-install'],
    });
    writePackageJson('storybook', {
      name: 'upgraded-storybook',
      devDependencies: { storybook: '^11.0.0-rc.3', '@storybook/react-vite': '^11.0.0-rc.3' },
    });
  });

  it('checks each workspace of a range', async () => {
    for (const name of ['app1', 'app2', 'app10']) {
      writePackageJson(`packages/${name}`, { name, devDependencies: { storybook: '^10.6.6' } });
    }
    writePackageJson('.', {
      name: 'root',
      private: true,
      workspaces: ['storybook', 'packages/app{1..10}'],
    });

    const [{ message }] = await outdatedWorkspaceDiagnostics();

    expect(message.match(/packages\/app\d+/g)).toEqual([
      'packages/app1',
      'packages/app10',
      'packages/app2',
    ]);
  });

  it('names a workspace that still declares Storybook packages of an older major', async () => {
    writeOutdatedPlaywrightWorkspace();
    writePackageJson('tools/eslint', {
      name: 'eslint-config',
      devDependencies: { 'eslint-plugin-storybook': '^10.6.3' },
    });
    writePackageJson('.', {
      name: 'root',
      private: true,
      workspaces: ['storybook', 'test/*', 'tools/*', '!test/own-install'],
    });

    expect(await outdatedWorkspaceDiagnostics()).toEqual([
      {
        type: DiagnosticType.OUTDATED_WORKSPACE_PACKAGES,
        title: 'Workspaces declare an older Storybook',
        message: [
          'These workspaces of your monorepo still declare Storybook packages that exclude 11.0.0-rc.3:',
          '',
          '- test/playwright/package.json: @storybook/react-vite ^10.6.6, storybook ^10.6.6',
          '- tools/eslint/package.json: eslint-plugin-storybook ^10.6.3',
          '',
          'Storybook packages of different versions in one install can load each other at the wrong version, which can stop Storybook from starting.',
          'Update these entries to ^11.0.0-rc.3, or upgrade the Storybook they belong to with `npx storybook@11.0.0-rc.3 upgrade --config-dir <its config directory>`.',
          'Then run `npm install`, then `npm dedupe`, as an install alone can keep the old version in your lockfile.',
        ].join('\n'),
        project: { configDir: join(root, 'storybook', '.storybook') },
      },
    ]);
  });

  it.each([PackageManagerName.YARN1, PackageManagerName.BUN])(
    'advises only an install with %s, which has no dedupe command',
    async (packageManagerType) => {
      writeOutdatedPlaywrightWorkspace();

      const [{ message }] = await outdatedWorkspaceDiagnostics({ packageManagerType });

      expect(message.split('\n').at(-1)).toBe(
        `Then run \`${commandNames[packageManagerType]} install\`.`
      );
    }
  );

  it('advises the dedupe command of pnpm', async () => {
    writeOutdatedPlaywrightWorkspace();

    const [{ message }] = await outdatedWorkspaceDiagnostics({
      packageManagerType: PackageManagerName.PNPM,
    });

    expect(message.split('\n').at(-1)).toBe(
      'Then run `pnpm install`, then `pnpm dedupe`, as an install alone can keep the old version in your lockfile.'
    );
  });

  it('stays silent when every workspace range allows the installed version', async () => {
    writePackageJson('test/both-majors', {
      name: 'both-majors',
      devDependencies: { storybook: '^10.6.6 || ^11.0.0-rc.3' },
    });
    writePackageJson('test/linked', {
      name: 'linked',
      devDependencies: { storybook: 'workspace:*', '@storybook/react-vite': 'catalog:' },
    });
    writePackageJson('test/unrelated', {
      name: 'unrelated',
      devDependencies: { 'storybook-addon-tag-badges': '^3.1.0', vite: '^7.1.0' },
    });

    expect(await outdatedWorkspaceDiagnostics()).toEqual([]);
  });

  it('ignores packages whose names match properties of a plain object', async () => {
    writePackageJson('test/object-keys', {
      name: 'object-keys',
      dependencies: { constructor: '^1.0.0', toString: '^2.0.0' },
    });

    expect(await outdatedWorkspaceDiagnostics()).toEqual([]);
  });

  it('ignores @storybook/mcp on its own 0.x line, which does not depend on Storybook', async () => {
    writePackageJson('test/mcp', {
      name: 'mcp-server',
      dependencies: { '@storybook/mcp': '^0.6.0' },
    });

    expect(await outdatedWorkspaceDiagnostics()).toEqual([]);
  });

  it.each(['<11', '0.x || ^10', '>=0.5 <11'])(
    'names a range that starts on 0.x but reaches a later major below 11 (%s)',
    async (range) => {
      writePackageJson('test/legacy', {
        name: 'legacy',
        devDependencies: { storybook: range },
      });

      const [{ message }] = await outdatedWorkspaceDiagnostics();

      expect(message).toContain(`- test/legacy/package.json: storybook ${range}`);
    }
  );

  it('names an older pin of the same major, which still installs a second copy', async () => {
    writePackageJson('test/pinned', {
      name: 'pinned',
      devDependencies: { storybook: '11.0.0-rc.2' },
    });

    const [{ message }] = await outdatedWorkspaceDiagnostics();

    expect(message).toContain('- test/pinned/package.json: storybook 11.0.0-rc.2');
  });

  it('names an older peer range, which npm installs as well', async () => {
    writePackageJson('test/addon', {
      name: 'addon',
      peerDependencies: { storybook: '^10.0.0' },
      devDependencies: { storybook: '^11.0.0-rc.3' },
    });
    writePackageJson('test/shared-peer', {
      name: 'shared-peer',
      peerDependencies: { storybook: '^10.6.6' },
      devDependencies: { storybook: '^10.6.6' },
    });
    writePackageJson('test/current-peer', {
      name: 'current-peer',
      peerDependencies: { storybook: '^10.0.0 || ^11.0.0-0' },
    });

    const [{ message }] = await outdatedWorkspaceDiagnostics();

    expect(message).toContain('- test/addon/package.json: storybook ^10.0.0 (peer)\n');
    expect(message).toContain('- test/shared-peer/package.json: storybook ^10.6.6\n');
    expect(message).not.toContain('current-peer');
  });

  it('stays silent for a canary Storybook, which no older range can exclude', async () => {
    writeOutdatedPlaywrightWorkspace();

    expect(
      await outdatedWorkspaceDiagnostics({ storybookVersion: '0.0.0-pr-37882-sha-aaddc5d4' })
    ).toEqual([]);
  });

  it('ignores a folder that the workspaces exclude, as it has an install of its own', async () => {
    writePackageJson('test/own-install', {
      name: 'own-install',
      devDependencies: { storybook: '^10.6.6' },
    });

    expect(await outdatedWorkspaceDiagnostics()).toEqual([]);
  });

  it.each(['examples/app', 'test/own-install'])(
    'stays silent for a Storybook in %s, which is not part of the workspace install',
    async (projectDir) => {
      writeOutdatedPlaywrightWorkspace();
      writePackageJson(projectDir, {
        name: 'separate-install',
        devDependencies: { storybook: '^11.0.0-rc.3' },
      });

      expect(await outdatedWorkspaceDiagnostics({ projectDir })).toEqual([]);
    }
  );

  it('skips a workspace package.json that cannot be read, and still reports the others', async () => {
    writeOutdatedPlaywrightWorkspace();
    writeFile(join(root, 'test/broken/package.json'), '{ "name": ');
    memoryFs.mkdirSync(join(root, 'test/dangling'), { recursive: true });
    memoryFs.symlinkSync(join(root, 'missing.json'), join(root, 'test/dangling/package.json'));

    const diagnostics = await outdatedWorkspaceDiagnostics();

    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].message).toContain('- test/playwright/package.json:');
    expect(diagnostics[0].message).not.toContain('test/broken');
  });

  it('does not follow a symbolic link to a folder outside the workspace', async () => {
    const outside = resolve('/outside');
    writeFile(
      join(outside, 'package.json'),
      JSON.stringify({ name: 'outside', devDependencies: { storybook: '^10.6.6' } })
    );
    memoryFs.symlinkSync(outside, join(root, 'test-link'));
    writePackageJson('.', { name: 'root', private: true, workspaces: ['storybook', 'test-*'] });

    expect(await outdatedWorkspaceDiagnostics()).toEqual([]);
  });
});

import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { JsPackageManager } from 'storybook/internal/common';
import type { StorybookConfigRaw } from 'storybook/internal/types';

import { join } from 'pathe';

import { getDoctorDiagnostics } from './index.ts';
import { DiagnosticType } from './types.ts';

describe('getDoctorDiagnostics outdated workspace packages check', () => {
  let root: string;

  const writePackageJson = (dir: string, packageJson: object) => {
    mkdirSync(join(root, dir), { recursive: true });
    writeFileSync(join(root, dir, 'package.json'), JSON.stringify(packageJson, null, 2));
  };

  const diagnose = () =>
    getDoctorDiagnostics({
      configDir: join(root, 'storybook'),
      packageManager: {
        packageJsonPaths: [join(root, 'storybook', 'package.json'), join(root, 'package.json')],
        getAllDependencies: () => ({ storybook: '^11.0.0-rc.3' }),
        findInstallations: async () => undefined,
        getOverrideSources: () => [],
      } as unknown as JsPackageManager,
      storybookVersion: '11.0.0-rc.3',
      mainConfig: {} as StorybookConfigRaw,
    });

  const outdatedWorkspaceDiagnostics = async () =>
    (await diagnose()).filter(({ type }) => type === DiagnosticType.OUTDATED_WORKSPACE_PACKAGES);

  beforeEach(() => {
    JsPackageManager.packageJsonCache.clear();
    root = mkdtempSync(join(realpathSync(tmpdir()), 'sb-doctor-workspaces-'));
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

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('names a workspace that still declares Storybook packages of an older major', async () => {
    writePackageJson('test/playwright', {
      name: 'playwright-storybook',
      devDependencies: {
        '@playwright/test': '^1.65.0',
        '@storybook/react-vite': '^10.6.6',
        storybook: '^10.6.6',
      },
    });

    expect(await outdatedWorkspaceDiagnostics()).toEqual([
      {
        type: DiagnosticType.OUTDATED_WORKSPACE_PACKAGES,
        title: 'Workspaces declare an older Storybook',
        message: [
          'These workspaces of your monorepo still declare Storybook packages that exclude 11.0.0-rc.3:',
          '',
          '- test/playwright/package.json: @storybook/react-vite ^10.6.6, storybook ^10.6.6',
          '',
          'They install a second Storybook next to 11.0.0-rc.3, and Storybook packages can load the wrong one, which stops Storybook from starting.',
          'Update these entries to ^11.0.0-rc.3, or upgrade the Storybook they belong to with `storybook upgrade --config-dir <its config directory>`.',
          'Then install and deduplicate your dependencies (for example `npm install`, then `npm dedupe`), as an install alone can keep the old version in your lockfile.',
        ].join('\n'),
        project: { configDir: join(root, 'storybook') },
      },
    ]);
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

  it('ignores a folder that the workspaces exclude, as it has an install of its own', async () => {
    writePackageJson('test/own-install', {
      name: 'own-install',
      devDependencies: { storybook: '^10.6.6' },
    });

    expect(await outdatedWorkspaceDiagnostics()).toEqual([]);
  });
});

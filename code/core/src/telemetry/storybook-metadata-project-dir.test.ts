import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

import type { MockInstance } from 'vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getStorybookInfo, loadMainConfig } from 'storybook/internal/common';
import { SupportedBuilder, SupportedFramework, SupportedRenderer } from 'storybook/internal/types';

import * as pkg from 'empathic/package';
import { join } from 'pathe';

import { getMonorepoType } from '../shared/utils/get-monorepo-type.ts';
import { getApplicationFileCount } from './get-application-file-count.ts';
import { analyzeEcosystemPackages } from './get-known-packages.ts';
import { getPackageManagerInfo } from './get-package-manager-info.ts';
import { getPortableStoriesFileCount } from './get-portable-stories-usage.ts';
import { getActualPackageVersion, getActualPackageVersions } from './package-json.ts';
import { getStorybookMetadata } from './storybook-metadata.ts';

vi.mock(import('../cli/globalSettings.ts'), { spy: true });
vi.mock('./detect-agent.ts', () => ({
  detectAgent: vi.fn().mockReturnValue(undefined),
}));
vi.mock(import('./package-json.ts'), { spy: true });
vi.mock(import('../shared/utils/get-monorepo-type.ts'), { spy: true });
vi.mock(import('./get-package-manager-info.ts'), { spy: true });
vi.mock(import('./get-portable-stories-usage.ts'), { spy: true });
vi.mock(import('./get-application-file-count.ts'), { spy: true });
vi.mock(import('./get-known-packages.ts'), { spy: true });
vi.mock(import('storybook/internal/common'), { spy: true });

beforeEach(() => {
  vi.mocked(getStorybookInfo).mockResolvedValue({
    framework: SupportedFramework.REACT_VITE,
    renderer: SupportedRenderer.REACT,
    builder: SupportedBuilder.VITE,
    frameworkPackage: '@storybook/react-vite',
    rendererPackage: '@storybook/react',
    builderPackage: '@storybook/builder-vite',
    addons: [],
    mainConfig: { stories: [] },
    mainConfigPath: '',
    previewConfigPath: '',
    managerConfigPath: '',
    version: 'x.x.x',
  });
  vi.mocked(getMonorepoType).mockReturnValue(undefined);
  vi.mocked(getPackageManagerInfo).mockResolvedValue(undefined);
  vi.mocked(getPortableStoriesFileCount).mockResolvedValue(0);
  vi.mocked(getApplicationFileCount).mockResolvedValue(0);
  vi.mocked(analyzeEcosystemPackages).mockResolvedValue({});
  vi.mocked(getActualPackageVersion).mockImplementation(async (name) => ({
    name,
    version: 'x.x.x',
  }));
  vi.mocked(getActualPackageVersions).mockResolvedValue([]);
});

describe('getStorybookMetadata', () => {
  let root: string;
  let cwdSpy: MockInstance | undefined;

  const writePackageJson = (dir: string, packageJson: Record<string, unknown>) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify(packageJson));
  };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'sb-telemetry-metadata-'));
  });

  afterEach(() => {
    cwdSpy?.mockRestore();
    rmSync(root, { recursive: true, force: true });
  });

  it("reads the current project's package.json for configDir '.'", async () => {
    writePackageJson(root, { name: 'current-project', dependencies: { react: '18.0.0' } });
    cwdSpy = vi.spyOn(process, 'cwd').mockReturnValue(root);

    await getStorybookMetadata('.');

    expect(analyzeEcosystemPackages).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'current-project' }),
      root
    );
  });

  it('reads the nested project package.json for an absolute configDir, not the cwd root', async () => {
    const webDir = join(root, 'apps', 'web');
    writePackageJson(root, { name: 'monorepo-root' });
    writePackageJson(webDir, { name: 'web', dependencies: { react: '18.0.0' } });
    cwdSpy = vi.spyOn(process, 'cwd').mockReturnValue(root);
    vi.mocked(loadMainConfig).mockResolvedValueOnce({ stories: [] });

    await getStorybookMetadata(join(webDir, '.storybook'));

    expect(analyzeEcosystemPackages).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'web' }),
      webDir
    );
    expect(getActualPackageVersion).toHaveBeenCalledWith('react', webDir);
  });

  it('reads the project package.json for an absolute root-level configDir, not its parent', async () => {
    const appDir = join(root, 'app');
    writePackageJson(root, { name: 'monorepo-root', dependencies: { react: '17.0.0' } });
    writePackageJson(appDir, { name: 'app', dependencies: { react: '18.0.0' } });
    cwdSpy = vi.spyOn(process, 'cwd').mockReturnValue(appDir);
    vi.mocked(loadMainConfig).mockResolvedValueOnce({ stories: [] });

    await getStorybookMetadata(appDir);

    expect(analyzeEcosystemPackages).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'app' }),
      appDir
    );
    expect(getActualPackageVersion).toHaveBeenCalledWith('react', appDir);
  });

  it('skips a package.json in the config dir that declares no dependencies', async () => {
    const configDir = join(root, '.storybook');
    writePackageJson(root, { name: 'project', dependencies: { react: '18.0.0' } });
    writePackageJson(configDir, { type: 'module' });
    cwdSpy = vi.spyOn(process, 'cwd').mockReturnValue(root);
    vi.mocked(loadMainConfig).mockResolvedValueOnce({ stories: [] });

    await getStorybookMetadata(configDir);

    expect(analyzeEcosystemPackages).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'project' }),
      root
    );
  });

  it('uses the current working directory as the project directory when no package.json exists', async () => {
    expect(pkg.up({ cwd: root })).toBeUndefined();
    cwdSpy = vi.spyOn(process, 'cwd').mockReturnValue(root);
    vi.mocked(loadMainConfig).mockResolvedValueOnce({ stories: [] });

    await getStorybookMetadata(join(root, '.storybook'));

    expect(analyzeEcosystemPackages).toHaveBeenCalledWith({}, root);
    expect(getApplicationFileCount).toHaveBeenCalledWith(root);
  });
});

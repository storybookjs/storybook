import { mkdir } from 'node:fs/promises';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { cliStoriesTargetPath, copyTemplateFiles } from 'storybook/internal/cli';
import type { JsPackageManager } from 'storybook/internal/common';
import { prompt } from 'storybook/internal/node-logger';
import {
  SupportedBuilder,
  SupportedFramework,
  SupportedLanguage,
  SupportedRenderer,
} from 'storybook/internal/types';

import { DependencyCollector } from '../dependency-collector.ts';
import { baseGenerator } from './baseGenerator.ts';
import { configureMain, configurePreview } from './configure.ts';
import { rewriteCopiedStoryPreviewImports } from './csf-factories.ts';

vi.mock('node:fs/promises', { spy: true });
vi.mock('storybook/internal/cli', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });
vi.mock('./configure.ts', { spy: true });
vi.mock('./csf-factories.ts', { spy: true });

describe('baseGenerator', () => {
  const packageManager = {
    isStorybookInMonorepo: () => false,
    primaryPackageJson: { packageJson: {} },
    getVersionedPackages: async (packages: string[]) => packages,
    addStorybookCommandInScripts: () => {},
  } as unknown as JsPackageManager;

  const generate = (skipInstall: boolean) =>
    baseGenerator(
      packageManager,
      { type: 'devDependencies', skipInstall },
      {
        language: SupportedLanguage.TYPESCRIPT,
        builder: SupportedBuilder.VITE,
        framework: SupportedFramework.REACT_VITE,
        renderer: SupportedRenderer.REACT,
        linkable: false,
        yes: true,
        features: new Set(),
        dependencyCollector: new DependencyCollector(),
      },
      {}
    );

  const downloadError = new Error('Cannot find @storybook/react-vite/package.json');

  beforeEach(() => {
    vi.mocked(mkdir).mockResolvedValue(undefined);
    vi.mocked(prompt.taskLog).mockReturnValue({
      message: vi.fn(),
      success: vi.fn(),
      error: vi.fn(),
      group: vi.fn(),
    });
    vi.mocked(configureMain).mockResolvedValue({ mainPath: './.storybook/main.ts' });
    vi.mocked(configurePreview).mockResolvedValue({ previewConfigPath: './.storybook/preview.ts' });
    vi.mocked(cliStoriesTargetPath).mockResolvedValue('./stories');
    vi.mocked(copyTemplateFiles).mockResolvedValue(undefined);
    vi.mocked(rewriteCopiedStoryPreviewImports).mockResolvedValue(undefined);
  });

  it('copies the framework templates before the install when they can be fetched', async () => {
    const { postInstall } = await generate(false);

    expect(copyTemplateFiles).toHaveBeenCalledOnce();
    expect(rewriteCopiedStoryPreviewImports).toHaveBeenCalledOnce();
    expect(postInstall).toBeUndefined();
  });

  it('copies the framework templates after the install when they cannot be fetched before it', async () => {
    vi.mocked(copyTemplateFiles).mockRejectedValueOnce(downloadError);

    const { postInstall } = await generate(false);

    expect(rewriteCopiedStoryPreviewImports).not.toHaveBeenCalled();

    await postInstall?.();

    expect(copyTemplateFiles).toHaveBeenCalledTimes(2);
    expect(rewriteCopiedStoryPreviewImports).toHaveBeenCalledWith({
      destination: './stories',
      previewConfigPath: './.storybook/preview.ts',
    });
  });

  it('fails when the framework templates cannot be fetched and the install is skipped', async () => {
    vi.mocked(copyTemplateFiles).mockRejectedValueOnce(downloadError);

    await expect(generate(true)).rejects.toThrow(downloadError);
  });
});

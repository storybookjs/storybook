import { mkdir, readdir, rm } from 'node:fs/promises';
import { basename } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { cliStoriesTargetPath, copyTemplateFiles } from 'storybook/internal/cli';
import type { JsPackageManager } from 'storybook/internal/common';
import { logger, prompt } from 'storybook/internal/node-logger';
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
import reactNativeWebGenerator from './REACT_NATIVE_WEB/index.ts';
import type { FrameworkOptions } from './types.ts';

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

  const generate = (skipInstall: boolean, options: FrameworkOptions = {}) =>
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
      options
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
    const { copyTemplatesAfterInstall } = await generate(false);

    expect(copyTemplateFiles).toHaveBeenCalledOnce();
    expect(rewriteCopiedStoryPreviewImports).toHaveBeenCalledOnce();
    expect(copyTemplatesAfterInstall).toBeUndefined();
  });

  it('copies the framework templates after the install when they cannot be fetched before it', async () => {
    vi.mocked(copyTemplateFiles).mockRejectedValueOnce(downloadError);

    const { copyTemplatesAfterInstall } = await generate(false);

    expect(rewriteCopiedStoryPreviewImports).not.toHaveBeenCalled();
    expect(logger.debug).toHaveBeenCalledWith(expect.stringContaining(downloadError.message));

    await copyTemplatesAfterInstall?.();

    expect(copyTemplateFiles).toHaveBeenCalledTimes(2);
    expect(rewriteCopiedStoryPreviewImports).toHaveBeenCalledWith({
      destination: './stories',
      previewConfigPath: './.storybook/preview.ts',
    });
  });

  it.each([
    { copy: 'before', failures: 0 },
    { copy: 'after', failures: 1 },
  ])(
    'removes the CSS of React Native Web when the templates are copied $copy the install',
    async ({ failures }) => {
      const files = new Set<string>();
      vi.mocked(readdir).mockImplementation((async () => [...files]) as unknown as typeof readdir);
      vi.mocked(rm).mockImplementation(async (path) => {
        files.delete(basename(String(path)));
      });
      let attempts = 0;
      vi.mocked(copyTemplateFiles).mockImplementation(async () => {
        // The common files are copied first, so they are there even when the copy fails
        files.add('button.css');
        if (attempts++ < failures) {
          throw downloadError;
        }
        files.add('Button.stories.tsx');
      });

      const { copyTemplatesAfterInstall } = await generate(
        false,
        await reactNativeWebGenerator.configure()
      );
      await copyTemplatesAfterInstall?.();

      expect([...files]).toEqual(['Button.stories.tsx']);
    }
  );

  it('fails when the framework templates cannot be fetched and the install is skipped', async () => {
    vi.mocked(copyTemplateFiles).mockRejectedValueOnce(downloadError);

    await expect(generate(true)).rejects.toThrow(downloadError);
  });
});

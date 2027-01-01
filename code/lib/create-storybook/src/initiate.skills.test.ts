import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectType, installSkills } from 'storybook/internal/cli';
import {
  cache,
  HandledError,
  type JsPackageManager,
  loadMainConfig,
  updateProjectRecord,
  versions,
} from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import { telemetry } from 'storybook/internal/telemetry';
import {
  Feature,
  SupportedBuilder,
  SupportedFramework,
  SupportedLanguage,
  SupportedRenderer,
} from 'storybook/internal/types';

import {
  executeAddonConfiguration,
  executeDependencyInstallation,
  executeFinalization,
  executeFrameworkDetection,
  executeGeneratorExecution,
  executePreflightCheck,
  executeProjectDetection,
  executeTypeScriptDependency,
  executeUserPreferences,
} from './commands/index.ts';
import { doInitiate } from './initiate.ts';
import { FeatureCompatibilityService } from './services/FeatureCompatibilityService.ts';

vi.mock('storybook/internal/cli', { spy: true });
vi.mock('storybook/internal/telemetry');
vi.mock('./commands/index.ts', { spy: true });
vi.mock('./generators/index.ts');
vi.mock('./services/FeatureCompatibilityService.ts', { spy: true });
vi.mock(import('storybook/internal/common'), async (importOriginal) => ({
  ...(await importOriginal()),
  cache: { set: vi.fn().mockResolvedValue(undefined) } as never,
  loadMainConfig: vi.fn(),
  updateProjectRecord: vi.fn(),
}));

const packageManager = {
  getPackageCommand: () => 'npx storybook skills setup',
} as Partial<JsPackageManager> as JsPackageManager;

const initiateWith = (...features: Feature[]) => {
  vi.mocked(executeUserPreferences).mockResolvedValue({
    newUser: false,
    selectedFeatures: new Set(features),
    userDecidedFeatures: new Set(Object.values(Feature)),
  });
  return doInitiate({ packageManager: 'npm' } as Parameters<typeof doInitiate>[0]);
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(telemetry).mockResolvedValue(undefined);
  vi.mocked(executePreflightCheck).mockResolvedValue({ packageManager, isEmptyProject: false });
  vi.mocked(executeProjectDetection).mockResolvedValue({
    projectType: ProjectType.REACT,
    language: SupportedLanguage.TYPESCRIPT,
  });
  vi.mocked(executeFrameworkDetection).mockResolvedValue({
    framework: SupportedFramework.REACT_VITE,
    builder: SupportedBuilder.VITE,
    renderer: SupportedRenderer.REACT,
  });
  vi.mocked(executeTypeScriptDependency).mockResolvedValue('already-installed');
  vi.mocked(
    FeatureCompatibilityService.prototype.validateTestFeatureCompatibility
  ).mockResolvedValue({ compatible: true });
  vi.mocked(executeGeneratorExecution).mockResolvedValue({
    configDir: '.storybook',
    storybookCommand: 'npm run storybook',
    extraAddons: [],
    skippedBaseGenerator: false,
  } as Awaited<ReturnType<typeof executeGeneratorExecution>>);
  vi.mocked(executeDependencyInstallation).mockResolvedValue(undefined);
  vi.mocked(executeAddonConfiguration).mockResolvedValue({ status: 'success' });
  vi.mocked(executeFinalization).mockResolvedValue(undefined);
  vi.mocked(installSkills).mockResolvedValue({ result: 'installed', source: 'ai-feature' });
  vi.mocked(loadMainConfig).mockResolvedValue({ stories: [] } as never);
  vi.mocked(updateProjectRecord).mockResolvedValue(true);
});

describe('init: the skills step', () => {
  it('installs the skills when the AI feature is selected, and reports the result', async () => {
    await initiateWith(Feature.DOCS, Feature.AI);

    expect(installSkills).toHaveBeenCalledWith({
      packageManager,
      source: 'ai-feature',
      testSupported: false,
      sawEveryStorybook: false,
    });
    expect(telemetry).toHaveBeenCalledWith('init-step', {
      step: 'skills',
      result: 'installed',
      source: 'ai-feature',
    });
  });

  it('gives the section a test step when the main config lists addon-vitest', async () => {
    vi.mocked(loadMainConfig).mockResolvedValue({
      stories: [],
      addons: ['@storybook/addon-vitest'],
    } as never);

    await initiateWith(Feature.DOCS, Feature.TEST, Feature.AI);

    expect(installSkills).toHaveBeenCalledWith(expect.objectContaining({ testSupported: true }));
  });

  it('falls back to the selected test feature when the main config cannot be read', async () => {
    vi.mocked(loadMainConfig).mockRejectedValue(new Error('cannot load main.ts'));

    await initiateWith(Feature.DOCS, Feature.TEST, Feature.AI);
    expect(installSkills).toHaveBeenLastCalledWith(
      expect.objectContaining({ testSupported: true })
    );

    await initiateWith(Feature.DOCS, Feature.AI);
    expect(installSkills).toHaveBeenLastCalledWith(
      expect.objectContaining({ testSupported: false })
    );
  });

  it('installs nothing without the AI feature', async () => {
    await initiateWith(Feature.DOCS, Feature.TEST);

    expect(installSkills).not.toHaveBeenCalled();
  });

  it('installs nothing on a framework without the AI features, even when AI is selected', async () => {
    vi.mocked(executeFrameworkDetection).mockResolvedValue({
      framework: SupportedFramework.HTML_VITE,
      builder: SupportedBuilder.VITE,
      renderer: SupportedRenderer.HTML,
    });

    await initiateWith(Feature.AI);

    expect(installSkills).not.toHaveBeenCalled();
    expect(executeFinalization).toHaveBeenCalledWith(
      expect.objectContaining({ showAiInstructions: false })
    );
  });

  it('prints the setup prompt where AI setup is supported', async () => {
    await initiateWith(Feature.AI);

    expect(executeFinalization).toHaveBeenCalledWith(
      expect.objectContaining({ showAiInstructions: true })
    );
  });

  it('installs the skills without the setup prompt where AI setup is not supported', async () => {
    vi.mocked(executeFrameworkDetection).mockResolvedValue({
      framework: SupportedFramework.NEXTJS,
      builder: SupportedBuilder.WEBPACK5,
      renderer: SupportedRenderer.REACT,
    });

    await initiateWith(Feature.AI);

    expect(installSkills).toHaveBeenCalledWith({
      packageManager,
      source: 'ai-feature',
      testSupported: false,
      sawEveryStorybook: false,
    });
    expect(executeFinalization).toHaveBeenCalledWith(
      expect.objectContaining({ showAiInstructions: false })
    );
  });
});

describe('init: dependency installation', () => {
  it('stops before configuring anything when the install fails', async () => {
    const installError = new HandledError(new Error('npm error code ETARGET'));
    vi.mocked(executeDependencyInstallation).mockRejectedValue(installError);

    await expect(initiateWith(Feature.DOCS, Feature.AI)).rejects.toBe(installError);

    expect(executeAddonConfiguration).not.toHaveBeenCalled();
    expect(installSkills).not.toHaveBeenCalled();
    expect(executeFinalization).not.toHaveBeenCalled();
  });

  it('starts the dev server after a successful install', async () => {
    vi.mocked(executeUserPreferences).mockResolvedValue({
      newUser: false,
      selectedFeatures: new Set([Feature.DOCS]),
      userDecidedFeatures: new Set(Object.values(Feature)),
    });

    const result = await doInitiate({ packageManager: 'npm', dev: true } as Parameters<
      typeof doInitiate
    >[0]);

    expect(result).toMatchObject({ shouldRunDev: true });
  });
});

describe('init: steps after the install', () => {
  const mockSteps = (copyTemplatesAfterInstall: () => Promise<void>) => {
    const postInstall = vi.fn<() => Promise<void>>().mockRejectedValue(new Error('expo failed'));
    vi.mocked(executeGeneratorExecution).mockResolvedValue({
      configDir: '.storybook',
      storybookCommand: 'npm run storybook',
      extraAddons: [],
      skippedBaseGenerator: false,
      shouldRunDev: undefined,
      postInstall,
      copyTemplatesAfterInstall,
    });
    return postInstall;
  };

  it('copies deferred templates after the install, and only warns when the generator hook fails', async () => {
    const copyTemplatesAfterInstall = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const postInstall = mockSteps(copyTemplatesAfterInstall);

    await initiateWith(Feature.ONBOARDING);

    expect(copyTemplatesAfterInstall).toHaveBeenCalledOnce();
    expect(copyTemplatesAfterInstall).toHaveBeenCalledAfter(
      vi.mocked(executeDependencyInstallation)
    );
    expect(copyTemplatesAfterInstall).toHaveBeenCalledBefore(postInstall);
    expect(logger.warn).toHaveBeenCalledWith('Post-install step failed: expo failed');
    expect(updateProjectRecord).toHaveBeenCalled();
    expect(cache.set).toHaveBeenCalledWith('onboarding-pending', true);
  });

  it('stops when the deferred templates cannot be copied', async () => {
    const copyError = new Error('Cannot find @storybook/react-vite/package.json');
    mockSteps(vi.fn().mockRejectedValue(copyError));

    // Without a result, `initiate` does not start the dev server
    await expect(initiateWith(Feature.ONBOARDING)).rejects.toBe(copyError);

    expect(executeAddonConfiguration).not.toHaveBeenCalled();
    expect(updateProjectRecord).not.toHaveBeenCalled();
    expect(cache.set).not.toHaveBeenCalled();
  });

  it('does not copy the deferred templates when the install fails', async () => {
    const copyTemplatesAfterInstall = vi.fn<() => Promise<void>>();
    mockSteps(copyTemplatesAfterInstall);
    vi.mocked(executeDependencyInstallation).mockRejectedValue(new Error('install failed'));

    await expect(initiateWith(Feature.ONBOARDING)).rejects.toThrow('install failed');

    expect(copyTemplatesAfterInstall).not.toHaveBeenCalled();
  });
});

describe('init: the project record', () => {
  it('records the version and a decision for each feature in the config dir', async () => {
    vi.mocked(executeUserPreferences).mockResolvedValue({
      newUser: true,
      selectedFeatures: new Set([Feature.DOCS, Feature.A11Y, Feature.ONBOARDING]),
      userDecidedFeatures: new Set([Feature.ONBOARDING, Feature.AI]),
    });
    vi.mocked(
      FeatureCompatibilityService.prototype.validateTestFeatureCompatibility
    ).mockResolvedValue({ compatible: false });

    await doInitiate({ packageManager: 'npm' } as Parameters<typeof doInitiate>[0]);

    const version = versions.storybook;
    expect(updateProjectRecord).toHaveBeenCalledWith('.storybook', {
      projectVersion: version,
      decisions: {
        docs: { answer: 'yes', version },
        a11y: { answer: 'yes', version },
        test: { answer: 'unsupported', version },
        onboarding: { answer: 'yes', version },
        ai: { answer: 'declined', version },
      },
    });
  });

  it('records docs and a11y as unsupported when the generator skips the base generator', async () => {
    vi.mocked(executeGeneratorExecution).mockResolvedValue({
      configDir: '.rnstorybook',
      storybookCommand: null,
      extraAddons: [],
      skippedBaseGenerator: true,
    } as Awaited<ReturnType<typeof executeGeneratorExecution>>);

    await initiateWith(Feature.DOCS, Feature.A11Y);

    expect(updateProjectRecord).toHaveBeenCalledWith(
      '.rnstorybook',
      expect.objectContaining({
        decisions: expect.objectContaining({
          docs: { answer: 'unsupported', version: versions.storybook },
          a11y: { answer: 'unsupported', version: versions.storybook },
        }),
      })
    );
  });

  it('records AI as not asked when CI skips the skills', async () => {
    vi.mocked(installSkills).mockResolvedValue({ result: 'skipped', source: 'ci' });

    await initiateWith(Feature.DOCS, Feature.AI);

    expect(updateProjectRecord).toHaveBeenCalledWith(
      '.storybook',
      expect.objectContaining({
        decisions: expect.objectContaining({
          ai: { answer: 'not-asked', version: versions.storybook },
        }),
      })
    );
  });

  it('also records the React Native config dir of a React Native and web setup', async () => {
    vi.mocked(executeProjectDetection).mockResolvedValue({
      projectType: ProjectType.REACT_NATIVE_AND_RNW,
      language: SupportedLanguage.TYPESCRIPT,
    });

    await initiateWith(Feature.DOCS, Feature.A11Y);

    const version = versions.storybook;
    expect(updateProjectRecord).toHaveBeenCalledWith(
      '.storybook',
      expect.objectContaining({
        decisions: expect.objectContaining({ docs: { answer: 'yes', version } }),
      })
    );
    expect(updateProjectRecord).toHaveBeenCalledWith(
      '.rnstorybook',
      expect.objectContaining({
        decisions: expect.objectContaining({
          docs: { answer: 'unsupported', version },
          a11y: { answer: 'unsupported', version },
        }),
      })
    );
  });

  it('records nothing when init fails', async () => {
    vi.mocked(executeDependencyInstallation).mockRejectedValue(new Error('install failed'));

    await expect(initiateWith(Feature.DOCS)).rejects.toThrow('install failed');

    expect(updateProjectRecord).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectType } from 'storybook/internal/cli';
import { type JsPackageManager, updateProjectRecord, versions } from 'storybook/internal/common';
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
  executeUserPreferences,
} from './commands/index.ts';
import { doInitiate } from './initiate.ts';
import { FeatureCompatibilityService } from './services/FeatureCompatibilityService.ts';

vi.mock('storybook/internal/telemetry');
vi.mock('./commands/index.ts', { spy: true });
vi.mock('./generators/index.ts');
vi.mock('./services/TelemetryService.ts');
vi.mock('./services/FeatureCompatibilityService.ts', { spy: true });
vi.mock(import('storybook/internal/common'), async (importOriginal) => ({
  ...(await importOriginal()),
  cache: { set: vi.fn().mockResolvedValue(undefined) } as never,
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
  vi.mocked(
    FeatureCompatibilityService.prototype.validateTestFeatureCompatibility
  ).mockResolvedValue({ compatible: true });
  vi.mocked(executeGeneratorExecution).mockResolvedValue({
    configDir: '.storybook',
    storybookCommand: 'npm run storybook',
    extraAddons: [],
    skippedBaseGenerator: false,
  } as Awaited<ReturnType<typeof executeGeneratorExecution>>);
  vi.mocked(executeDependencyInstallation).mockResolvedValue({ status: 'success' } as never);
  vi.mocked(executeAddonConfiguration).mockResolvedValue({ status: 'success' } as never);
  vi.mocked(executeFinalization).mockResolvedValue(undefined);
  vi.mocked(updateProjectRecord).mockResolvedValue(true);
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

  it('records AI as unsupported when init cannot offer the AI setup', async () => {
    vi.mocked(executePreflightCheck).mockResolvedValue({ packageManager, isEmptyProject: true });

    await initiateWith(Feature.DOCS);

    expect(updateProjectRecord).toHaveBeenCalledWith(
      '.storybook',
      expect.objectContaining({
        decisions: expect.objectContaining({
          ai: { answer: 'unsupported', version: versions.storybook },
        }),
      })
    );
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

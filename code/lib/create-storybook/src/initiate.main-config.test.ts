import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectType } from 'storybook/internal/cli';
import {
  type JsPackageManager,
  PackageManagerName,
  loadMainConfig,
} from 'storybook/internal/common';
import { MainFileEvaluationError } from 'storybook/internal/server-errors';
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
import { registerAllGenerators } from './generators/index.ts';
import { doInitiate } from './initiate.ts';
import { FeatureCompatibilityService } from './services/FeatureCompatibilityService.ts';

vi.mock('storybook/internal/cli', { spy: true });
vi.mock('storybook/internal/telemetry', { spy: true });
vi.mock('./commands/index.ts', { spy: true });
vi.mock('./generators/index.ts', { spy: true });
vi.mock('./services/FeatureCompatibilityService.ts', { spy: true });
vi.mock(import('storybook/internal/common'), async (importOriginal) => ({
  ...(await importOriginal()),
  cache: { set: vi.fn().mockResolvedValue(undefined) } as never,
  loadMainConfig: vi.fn(),
  updateProjectRecord: vi.fn(),
}));

const packageManager = {
  type: PackageManagerName.NPM,
  getPackageCommand: () => 'npx storybook',
} as Partial<JsPackageManager> as JsPackageManager;

const initiate = (options: { skipInstall?: boolean } = {}) =>
  doInitiate({ packageManager: 'npm', ...options } as Parameters<typeof doInitiate>[0]);

const mainConfigSteps = () =>
  vi
    .mocked(telemetry)
    .mock.calls.filter(
      ([event, payload]) =>
        event === 'init-step' && (payload as { step?: string }).step === 'main-config'
    );

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(telemetry).mockResolvedValue(undefined);
  vi.mocked(registerAllGenerators).mockReturnValue(undefined);
  vi.mocked(executePreflightCheck).mockResolvedValue({ packageManager, isEmptyProject: false });
  vi.mocked(executeUserPreferences).mockResolvedValue({
    newUser: false,
    selectedFeatures: new Set([Feature.DOCS]),
    userDecidedFeatures: new Set(),
  });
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
  } as Awaited<ReturnType<typeof executeGeneratorExecution>>);
  vi.mocked(executeDependencyInstallation).mockResolvedValue(undefined);
  vi.mocked(executeAddonConfiguration).mockResolvedValue({ status: 'success' });
  vi.mocked(executeFinalization).mockResolvedValue(undefined);
  vi.mocked(loadMainConfig).mockResolvedValue({ stories: [] } as never);
});

describe('init: the main-config step', () => {
  it('loads main once and reports that it loaded, before the init event', async () => {
    await initiate();

    expect(loadMainConfig).toHaveBeenCalledTimes(1);
    expect(loadMainConfig).toHaveBeenCalledWith({ configDir: '.storybook', skipCache: true });
    expect(mainConfigSteps()).toEqual([
      ['init-step', { step: 'main-config', result: 'loaded' }, { configDir: '.storybook' }],
    ]);
    const events = vi.mocked(telemetry).mock.calls.map(([event]) => event);
    expect(events.lastIndexOf('init-step')).toBeLessThan(events.indexOf('init'));
    expect(telemetry).toHaveBeenCalledWith(
      'init',
      expect.objectContaining({ skipInstall: false, packageManager: 'npm' }),
      { configDir: '.storybook' }
    );
  });

  it('loads main once and reports the error category when main does not load', async () => {
    const cause = Object.assign(new Error("Cannot find package '@storybook/react-vite'"), {
      code: 'ERR_MODULE_NOT_FOUND',
    });
    vi.mocked(loadMainConfig).mockRejectedValue(
      new MainFileEvaluationError({ location: '.storybook/main.ts', error: cause })
    );

    await initiate();

    expect(loadMainConfig).toHaveBeenCalledTimes(1);
    expect(mainConfigSteps()).toEqual([
      [
        'init-step',
        {
          step: 'main-config',
          result: 'failed',
          name: 'SB_CORE-SERVER_0007 (MainFileEvaluationError)',
          code: 7,
          category: 'CORE-SERVER',
          causeName: 'Error',
          causeCode: 'ERR_MODULE_NOT_FOUND',
          errorHash: expect.stringMatching(/^[0-9a-f]{64}$/),
        },
        { configDir: '.storybook' },
      ],
    ]);
  });

  it('does not load main and sends no main-config step with --skip-install', async () => {
    await initiate({ skipInstall: true });

    expect(loadMainConfig).not.toHaveBeenCalled();
    expect(mainConfigSteps()).toEqual([]);
    expect(telemetry).toHaveBeenCalledWith(
      'init',
      expect.objectContaining({ skipInstall: true, packageManager: 'npm' }),
      { configDir: '.storybook' }
    );
  });
});

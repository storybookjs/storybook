import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { AddonVitestService, ProjectType, globalSettings } from 'storybook/internal/cli';
import { PackageManagerName, isCI } from 'storybook/internal/common';
import { logger, prompt } from 'storybook/internal/node-logger';
import type { SupportedBuilder, SupportedRenderer } from 'storybook/internal/types';
import { Feature } from 'storybook/internal/types';

import type { CommandOptions } from '../generators/types.ts';
import { FeatureCompatibilityService } from '../services/FeatureCompatibilityService.ts';
import { TelemetryService } from '../services/TelemetryService.ts';
import { UserPreferencesCommand, executeUserPreferences } from './UserPreferencesCommand.ts';

vi.mock('storybook/internal/cli', { spy: true });
vi.mock('storybook/internal/common', { spy: true });
vi.mock('storybook/internal/node-logger', { spy: true });
vi.mock('../services/FeatureCompatibilityService', { spy: true });
vi.mock('../services/TelemetryService', { spy: true });

interface CommandWithPrivates {
  telemetryService: {
    trackNewUserCheck: ReturnType<typeof vi.fn>;
    trackInstallType: ReturnType<typeof vi.fn>;
    trackAiSetupNudge: ReturnType<typeof vi.fn>;
    trackPromptCancel: ReturnType<typeof vi.fn>;
  };
}

describe('UserPreferencesCommand', () => {
  let command: UserPreferencesCommand;
  const originalIsTTYDescriptor = Object.getOwnPropertyDescriptor(process.stdout, 'isTTY');

  const defaultExecuteOptions = {
    framework: null as null,
    builder: 'vite' as SupportedBuilder,
    renderer: 'react' as SupportedRenderer,
    projectType: ProjectType.REACT,
    isTestFeatureAvailable: true,
    isAiAvailable: false,
    isAiSetupAvailable: false,
  };

  afterAll(() => {
    if (originalIsTTYDescriptor) {
      Object.defineProperty(process.stdout, 'isTTY', originalIsTTYDescriptor);
    } else {
      Object.defineProperty(process.stdout, 'isTTY', {
        value: undefined,
        configurable: true,
      });
    }
  });

  beforeEach(() => {
    // Provide required CommandOptions to avoid undefined access
    const commandOptions: CommandOptions = {
      packageManager: PackageManagerName.NPM,
      disableTelemetry: true,
    };

    command = new UserPreferencesCommand(commandOptions);

    // Mock AddonVitestService
    const mockAddonVitestService = vi.fn().mockImplementation(() => ({
      validateCompatibility: vi.fn().mockResolvedValue({ compatible: true }),
    }));
    vi.mocked(AddonVitestService).mockImplementation(mockAddonVitestService);

    // Mock FeatureCompatibilityService
    vi.mocked(FeatureCompatibilityService).mockImplementation(function () {
      return {
        validateTestFeatureCompatibility: vi.fn().mockResolvedValue({ compatible: true }),
      };
    });

    // Mock TelemetryService
    vi.mocked(TelemetryService).mockImplementation(function () {
      return {
        trackNewUserCheck: vi.fn(),
        trackInstallType: vi.fn(),
        trackAiSetupNudge: vi.fn(),
        trackPromptCancel: vi.fn().mockResolvedValue(undefined),
      };
    });

    // Mock globalSettings
    const mockSettings = {
      value: { init: {} },
      save: vi.fn().mockResolvedValue(undefined),
      filePath: 'test-config.json',
    };
    vi.mocked(globalSettings).mockResolvedValue(
      mockSettings as unknown as Awaited<ReturnType<typeof globalSettings>>
    );

    // Create mock services
    const mockTelemetryService = {
      trackNewUserCheck: vi.fn(),
      trackInstallType: vi.fn(),
      trackAiSetupNudge: vi.fn(),
      trackPromptCancel: vi.fn().mockResolvedValue(undefined),
    };

    // Inject mocked services
    (command as unknown as CommandWithPrivates).telemetryService = mockTelemetryService;

    // Mock logger and prompt
    vi.mocked(logger.intro).mockImplementation(() => {});
    vi.mocked(logger.info).mockImplementation(() => {});
    vi.mocked(logger.warn).mockImplementation(() => {});
    vi.mocked(logger.log).mockImplementation(() => {});
    vi.mocked(isCI).mockReturnValue(false);

    // Reset isTTY to avoid leaking between tests
    Object.defineProperty(process.stdout, 'isTTY', {
      value: undefined,
      configurable: true,
    });

    // Reset sandbox env to avoid leaking between tests (or from the actual test environment)
    delete process.env.IN_STORYBOOK_SANDBOX;

    vi.clearAllMocks();

    // Re-apply mocks after clearAllMocks (which clears call history but not implementations,
    // however mockResolvedValueOnce queues may leak between tests, so reset prompt mocks)
    vi.mocked(prompt.select).mockReset();
    vi.mocked(prompt.confirm).mockReset();
  });

  describe('execute', () => {
    it('should return recommended config for new users in non-interactive mode', async () => {
      const result = await command.execute({
        ...defaultExecuteOptions,
        isTestFeatureAvailable: true,
      });

      expect(result.newUser).toBe(true);
      expect(result.selectedFeatures).toContain('docs');
      expect(result.selectedFeatures).toContain('test');
      expect(result.selectedFeatures).toContain('onboarding');
    });

    it('should prompt for new user in interactive mode', async () => {
      // Mock TTY
      Object.defineProperty(process.stdout, 'isTTY', {
        value: true,
        configurable: true,
      });

      vi.mocked(prompt.select).mockResolvedValueOnce(true); // new user

      const result = await command.execute(defaultExecuteOptions);

      expect(prompt.select).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'New to Storybook?',
        }),
        expect.objectContaining({ onCancel: expect.any(Function) })
      );
      expect(result.newUser).toBe(true);
      const telemetryService = (command as unknown as CommandWithPrivates).telemetryService;
      expect(telemetryService.trackNewUserCheck).toHaveBeenCalledWith(true);
    });

    it('should track prompt cancellation for the new user prompt and exit cleanly', async () => {
      Object.defineProperty(process.stdout, 'isTTY', {
        value: true,
        configurable: true,
      });

      vi.mocked(prompt.select).mockResolvedValueOnce(true);

      await command.execute(defaultExecuteOptions);

      const onCancel = vi.mocked(prompt.select).mock.calls[0]?.[1]?.onCancel;
      const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);

      await onCancel?.('cancel');

      const telemetryService = (command as unknown as CommandWithPrivates).telemetryService;
      expect(telemetryService.trackPromptCancel).toHaveBeenCalledWith('new-user-ask-onboarding');
      expect(exitSpy).toHaveBeenCalledWith(0);

      exitSpy.mockRestore();
    });

    it('should prompt for install type when not a new user', async () => {
      Object.defineProperty(process.stdout, 'isTTY', {
        value: true,
        configurable: true,
      });

      vi.mocked(prompt.select)
        .mockResolvedValueOnce(false) // not new user
        .mockResolvedValueOnce('light'); // minimal install

      const result = await command.execute(defaultExecuteOptions);

      expect(result.selectedFeatures.has(Feature.TEST)).toBe(false);
      expect(result.selectedFeatures.has(Feature.DOCS)).toBe(false);
      expect(result.selectedFeatures.has(Feature.ONBOARDING)).toBe(false);
    });

    it('should remove test feature if isTestFeatureAvailable is false', async () => {
      Object.defineProperty(process.stdout, 'isTTY', {
        value: true,
        configurable: true,
      });

      vi.mocked(prompt.select).mockResolvedValueOnce(true); // new user

      const result = await command.execute({
        ...defaultExecuteOptions,
        isTestFeatureAvailable: false,
      });

      expect(result.selectedFeatures.has(Feature.TEST)).toBe(false);
      expect(result.selectedFeatures.has(Feature.DOCS)).toBe(true);
      expect(result.selectedFeatures.has(Feature.ONBOARDING)).toBe(true);
    });
  });

  describe('userDecidedFeatures', () => {
    const interactive = () =>
      Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true });
    const aiOptions = { ...defaultExecuteOptions, isAiAvailable: true, isAiSetupAvailable: true };

    it('is empty when no prompt runs', async () => {
      const result = await command.execute(aiOptions);

      expect(result.userDecidedFeatures).toEqual(new Set());
    });

    it('holds every feature when a returning user answers the install type and AI prompts', async () => {
      interactive();
      vi.mocked(prompt.select)
        .mockResolvedValueOnce(false) // not new user
        .mockResolvedValueOnce('recommended');
      vi.mocked(prompt.confirm).mockResolvedValueOnce(false);

      const result = await command.execute(aiOptions);

      expect(result.userDecidedFeatures).toEqual(new Set(Object.values(Feature)));
    });

    it('holds onboarding and AI for a new user, who gets the recommended features without a prompt', async () => {
      interactive();
      vi.mocked(prompt.select).mockResolvedValueOnce(true); // new user
      vi.mocked(prompt.confirm).mockResolvedValueOnce(false);

      const result = await command.execute(aiOptions);

      expect(result.userDecidedFeatures).toEqual(new Set([Feature.ONBOARDING, Feature.AI]));
    });

    it('leaves out onboarding when accepting AI setup turns off the onboarding a new user asked for', async () => {
      interactive();
      vi.mocked(prompt.select).mockResolvedValueOnce(true); // new user
      vi.mocked(prompt.confirm).mockResolvedValueOnce(true);

      const result = await command.execute(aiOptions);

      expect(result.selectedFeatures.has(Feature.ONBOARDING)).toBe(false);
      expect(result.userDecidedFeatures).toEqual(new Set([Feature.AI]));
    });

    it('holds onboarding when the user chose "don\'t ask again" before', async () => {
      interactive();
      vi.mocked(globalSettings).mockResolvedValue({
        value: { init: { skipOnboarding: true } },
        save: vi.fn().mockResolvedValue(undefined),
      } as unknown as Awaited<ReturnType<typeof globalSettings>>);
      vi.mocked(prompt.select).mockResolvedValueOnce('light');

      const result = await command.execute(defaultExecuteOptions);

      expect(result.userDecidedFeatures).toEqual(
        new Set([Feature.ONBOARDING, Feature.DOCS, Feature.A11Y, Feature.TEST])
      );
    });

    it('holds every feature when the --features flag selects them', async () => {
      const featuresCommand = new UserPreferencesCommand({
        packageManager: PackageManagerName.NPM,
        disableTelemetry: true,
        features: [Feature.DOCS],
      });

      const result = await featuresCommand.execute(defaultExecuteOptions);

      expect(result.selectedFeatures).toEqual(new Set([Feature.DOCS]));
      expect(result.userDecidedFeatures).toEqual(new Set(Object.values(Feature)));
    });
  });

  describe('isTestFeatureAvailable option', () => {
    it('should include test feature when isTestFeatureAvailable=true in recommended install', async () => {
      const result = await command.execute({
        ...defaultExecuteOptions,
        isTestFeatureAvailable: true,
      });

      expect(result.selectedFeatures.has(Feature.TEST)).toBe(true);
    });

    it('should NOT include test feature when isTestFeatureAvailable=false in recommended install', async () => {
      const result = await command.execute({
        ...defaultExecuteOptions,
        isTestFeatureAvailable: false,
      });

      expect(result.selectedFeatures.has(Feature.TEST)).toBe(false);
      // Other features should still be present
      expect(result.selectedFeatures.has(Feature.DOCS)).toBe(true);
      expect(result.selectedFeatures.has(Feature.A11Y)).toBe(true);
    });
  });

  describe('AI setup prompt', () => {
    it('should include AI feature when user accepts AI setup in interactive mode', async () => {
      Object.defineProperty(process.stdout, 'isTTY', {
        value: true,
        configurable: true,
      });

      vi.mocked(prompt.select).mockResolvedValueOnce(true); // new user
      vi.mocked(prompt.confirm).mockResolvedValueOnce(true); // AI setup: yes

      const result = await command.execute({
        ...defaultExecuteOptions,
        isAiAvailable: true,
        isAiSetupAvailable: true,
      });

      expect(prompt.confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Do you want AI features, like skills and prompts, in your Storybook?',
          initialValue: true,
        }),
        expect.objectContaining({ onCancel: expect.any(Function) })
      );
      expect(result.selectedFeatures.has(Feature.AI)).toBe(true);
    });

    it('should not include ONBOARDING feature when user accepts AI setup', async () => {
      Object.defineProperty(process.stdout, 'isTTY', {
        value: true,
        configurable: true,
      });

      vi.mocked(prompt.select).mockResolvedValueOnce(true); // new user
      vi.mocked(prompt.confirm).mockResolvedValueOnce(true); // AI setup: yes

      const result = await command.execute({
        ...defaultExecuteOptions,
        isAiAvailable: true,
        isAiSetupAvailable: true,
      });

      expect(result.selectedFeatures.has(Feature.AI)).toBe(true);
      expect(result.selectedFeatures.has(Feature.ONBOARDING)).toBe(false);
    });

    it('should include ONBOARDING when AI is selected inside a sandbox (IN_STORYBOOK_SANDBOX)', async () => {
      Object.defineProperty(process.stdout, 'isTTY', {
        value: true,
        configurable: true,
      });
      vi.mocked(prompt.select).mockResolvedValueOnce(true); // new user
      vi.mocked(prompt.confirm).mockResolvedValueOnce(true); // AI setup: yes

      const oldInSandbox = process.env.IN_STORYBOOK_SANDBOX;
      process.env.IN_STORYBOOK_SANDBOX = 'true';

      try {
        const result = await command.execute({
          ...defaultExecuteOptions,
          isAiAvailable: true,
          isAiSetupAvailable: true,
        });

        expect(result.selectedFeatures.has(Feature.AI)).toBe(true);
        expect(result.selectedFeatures.has(Feature.ONBOARDING)).toBe(true);
      } finally {
        if (oldInSandbox !== undefined) {
          process.env.IN_STORYBOOK_SANDBOX = oldInSandbox;
        } else {
          delete process.env.IN_STORYBOOK_SANDBOX;
        }
      }
    });

    it('should not include AI feature when user declines AI setup', async () => {
      Object.defineProperty(process.stdout, 'isTTY', {
        value: true,
        configurable: true,
      });

      vi.mocked(prompt.select).mockResolvedValueOnce(true); // new user
      vi.mocked(prompt.confirm).mockResolvedValueOnce(false); // AI setup: no

      const result = await command.execute({
        ...defaultExecuteOptions,
        isAiAvailable: true,
        isAiSetupAvailable: true,
      });

      expect(result.selectedFeatures.has(Feature.AI)).toBe(false);
    });

    it('should default AI to true when prompts are skipped (non-interactive)', async () => {
      Object.defineProperty(process.stdout, 'isTTY', {
        value: undefined,
        configurable: true,
      });

      const result = await command.execute({
        ...defaultExecuteOptions,
        isAiAvailable: true,
        isAiSetupAvailable: true,
      });

      expect(prompt.confirm).not.toHaveBeenCalled();
      expect(result.selectedFeatures.has(Feature.AI)).toBe(true);
    });

    it('should default AI to true when --yes flag is used', async () => {
      Object.defineProperty(process.stdout, 'isTTY', {
        value: true,
        configurable: true,
      });

      const commandOptions: CommandOptions = {
        packageManager: PackageManagerName.NPM,
        disableTelemetry: true,
        yes: true,
      };
      const yesCommand = new UserPreferencesCommand(commandOptions);

      // Inject mocked services
      (yesCommand as unknown as CommandWithPrivates).telemetryService = {
        trackNewUserCheck: vi.fn(),
        trackInstallType: vi.fn(),
        trackAiSetupNudge: vi.fn(),
        trackPromptCancel: vi.fn().mockResolvedValue(undefined),
      };

      const result = await yesCommand.execute({
        ...defaultExecuteOptions,
        isAiAvailable: true,
        isAiSetupAvailable: true,
      });

      expect(prompt.confirm).not.toHaveBeenCalled();
      expect(result.selectedFeatures.has(Feature.AI)).toBe(true);
    });

    it('should not prompt for AI setup when isAiAvailable is false', async () => {
      Object.defineProperty(process.stdout, 'isTTY', {
        value: true,
        configurable: true,
      });

      vi.mocked(prompt.select).mockResolvedValueOnce(true); // new user

      const result = await command.execute({
        ...defaultExecuteOptions,
        isAiAvailable: false,
      });

      expect(prompt.confirm).not.toHaveBeenCalled();
      expect(result.selectedFeatures.has(Feature.AI)).toBe(false);
    });

    it('should keep onboarding when AI is accepted where AI setup is not available', async () => {
      Object.defineProperty(process.stdout, 'isTTY', {
        value: true,
        configurable: true,
      });

      vi.mocked(prompt.select).mockResolvedValueOnce(true); // new user
      vi.mocked(prompt.confirm).mockResolvedValueOnce(true); // AI: yes

      const result = await command.execute({
        ...defaultExecuteOptions,
        isAiAvailable: true,
        isAiSetupAvailable: false,
      });

      expect(prompt.confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Do you want AI features, like skills, in your Storybook?',
        }),
        expect.anything()
      );
      expect(result.selectedFeatures.has(Feature.AI)).toBe(true);
      expect(result.selectedFeatures.has(Feature.ONBOARDING)).toBe(true);
      const telemetryService = (command as unknown as CommandWithPrivates).telemetryService;
      expect(telemetryService.trackAiSetupNudge).not.toHaveBeenCalled();
    });

    it('should not add the test feature to minimal installs where AI setup is not available', async () => {
      Object.defineProperty(process.stdout, 'isTTY', {
        value: true,
        configurable: true,
      });

      vi.mocked(prompt.select)
        .mockResolvedValueOnce(false) // not new user
        .mockResolvedValueOnce('light'); // minimal install
      vi.mocked(prompt.confirm).mockResolvedValueOnce(true); // AI: yes

      const result = await command.execute({
        ...defaultExecuteOptions,
        isAiAvailable: true,
        isAiSetupAvailable: false,
      });

      expect(result.selectedFeatures.has(Feature.AI)).toBe(true);
      expect(result.selectedFeatures.has(Feature.TEST)).toBe(false);
    });

    it('should include test feature in minimal installs when user accepts AI setup', async () => {
      Object.defineProperty(process.stdout, 'isTTY', {
        value: true,
        configurable: true,
      });

      vi.mocked(prompt.select)
        .mockResolvedValueOnce(false) // not new user
        .mockResolvedValueOnce('light'); // minimal install
      vi.mocked(prompt.confirm).mockResolvedValueOnce(true); // AI setup: yes

      const result = await command.execute({
        ...defaultExecuteOptions,
        isAiAvailable: true,
        isAiSetupAvailable: true,
      });

      expect(result.selectedFeatures.has(Feature.AI)).toBe(true);
      expect(result.selectedFeatures.has(Feature.TEST)).toBe(true);
      // Other recommended features should NOT be present with light install
      expect(result.selectedFeatures.has(Feature.DOCS)).toBe(false);
    });

    it('should not include test feature in minimal installs when user declines AI setup', async () => {
      Object.defineProperty(process.stdout, 'isTTY', {
        value: true,
        configurable: true,
      });

      vi.mocked(prompt.select)
        .mockResolvedValueOnce(false) // not new user
        .mockResolvedValueOnce('light'); // minimal install
      vi.mocked(prompt.confirm).mockResolvedValueOnce(false); // AI setup: no

      const result = await command.execute({
        ...defaultExecuteOptions,
        isAiAvailable: true,
        isAiSetupAvailable: true,
      });

      expect(result.selectedFeatures.has(Feature.AI)).toBe(false);
      expect(result.selectedFeatures.has(Feature.TEST)).toBe(false);
      expect(result.selectedFeatures.has(Feature.DOCS)).toBe(false);
    });

    it('should track ai-prompt-nudge telemetry when user accepts AI setup', async () => {
      Object.defineProperty(process.stdout, 'isTTY', {
        value: true,
        configurable: true,
      });

      vi.mocked(prompt.select).mockResolvedValueOnce(true); // new user
      vi.mocked(prompt.confirm).mockResolvedValueOnce(true); // AI setup: yes

      await command.execute({
        ...defaultExecuteOptions,
        isAiAvailable: true,
        isAiSetupAvailable: true,
      });

      const telemetryService = (command as unknown as CommandWithPrivates).telemetryService;
      expect(telemetryService.trackAiSetupNudge).toHaveBeenCalledWith({ skipPrompt: false });
    });

    it('should not track ai-prompt-nudge telemetry when user declines AI setup', async () => {
      Object.defineProperty(process.stdout, 'isTTY', {
        value: true,
        configurable: true,
      });

      vi.mocked(prompt.select).mockResolvedValueOnce(true); // new user
      vi.mocked(prompt.confirm).mockResolvedValueOnce(false); // AI setup: no

      await command.execute({
        ...defaultExecuteOptions,
        isAiAvailable: true,
        isAiSetupAvailable: true,
      });

      const telemetryService = (command as unknown as CommandWithPrivates).telemetryService;
      expect(telemetryService.trackAiSetupNudge).not.toHaveBeenCalled();
    });

    it('should track ai-prompt-nudge telemetry when AI is auto-accepted in non-interactive mode', async () => {
      // Non-interactive (no TTY) with AI available — auto-accepts
      const result = await command.execute({
        ...defaultExecuteOptions,
        isAiAvailable: true,
        isAiSetupAvailable: true,
      });

      expect(result.selectedFeatures.has(Feature.AI)).toBe(true);
      const telemetryService = (command as unknown as CommandWithPrivates).telemetryService;
      expect(telemetryService.trackAiSetupNudge).toHaveBeenCalledWith({ skipPrompt: true });
    });
  });

  describe('React Native-only projects', () => {
    it('uses the minimal config and records the explicit onboarding opt-out', async () => {
      Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true });

      vi.mocked(prompt.select).mockResolvedValueOnce(false);

      const result = await command.execute({
        ...defaultExecuteOptions,
        projectType: ProjectType.REACT_NATIVE,
      });

      expect(prompt.select).toHaveBeenCalledTimes(1);
      expect(prompt.select).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'New to Storybook?' }),
        expect.anything()
      );
      expect(result).toEqual({
        newUser: false,
        selectedFeatures: new Set(),
        userDecidedFeatures: new Set([Feature.ONBOARDING]),
      });

      const telemetryService = (command as unknown as CommandWithPrivates).telemetryService;
      expect(telemetryService.trackInstallType).toHaveBeenCalledExactlyOnceWith('light');
    });

    it('uses the minimal config when a new user requests onboarding', async () => {
      Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true });

      vi.mocked(prompt.select).mockResolvedValueOnce(true); // new user

      const result = await command.execute({
        ...defaultExecuteOptions,
        projectType: ProjectType.REACT_NATIVE,
      });

      expect(result).toEqual({
        newUser: true,
        selectedFeatures: new Set(),
        userDecidedFeatures: new Set(),
      });
    });

    it('should use the minimal config in non-interactive mode', async () => {
      const result = await command.execute({
        ...defaultExecuteOptions,
        projectType: ProjectType.REACT_NATIVE,
      });

      expect(prompt.select).not.toHaveBeenCalled();
      expect(result.selectedFeatures).toEqual(new Set());
      expect(result.userDecidedFeatures).toEqual(new Set());
    });

    it('should use the minimal config when --yes is set', async () => {
      Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true });

      const commandOptions: CommandOptions = {
        packageManager: PackageManagerName.NPM,
        disableTelemetry: true,
        yes: true,
      };
      const yesCommand = new UserPreferencesCommand(commandOptions);

      (yesCommand as unknown as CommandWithPrivates).telemetryService = {
        trackNewUserCheck: vi.fn(),
        trackInstallType: vi.fn(),
        trackAiSetupNudge: vi.fn(),
        trackPromptCancel: vi.fn().mockResolvedValue(undefined),
      };

      const result = await yesCommand.execute({
        ...defaultExecuteOptions,
        projectType: ProjectType.REACT_NATIVE,
      });

      expect(prompt.select).not.toHaveBeenCalled();
      expect(result.selectedFeatures).toEqual(new Set());
      expect(result.userDecidedFeatures).toEqual(new Set());
    });

    it.each([
      { isAiSetupAvailable: false, selectedFeatures: [Feature.AI] },
      { isAiSetupAvailable: true, selectedFeatures: [Feature.AI, Feature.TEST] },
    ])(
      'applies the AI choice when assisted setup availability is $isAiSetupAvailable',
      async ({ isAiSetupAvailable, selectedFeatures }) => {
        Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true });
        vi.mocked(prompt.select).mockResolvedValueOnce(true);
        vi.mocked(prompt.confirm).mockResolvedValueOnce(true);

        const result = await command.execute({
          ...defaultExecuteOptions,
          projectType: ProjectType.REACT_NATIVE,
          isAiAvailable: true,
          isAiSetupAvailable,
        });

        expect(prompt.select).toHaveBeenCalledTimes(1);
        expect(prompt.confirm).toHaveBeenCalledTimes(1);
        expect(result.selectedFeatures).toEqual(new Set(selectedFeatures));
        expect(result.userDecidedFeatures).toEqual(new Set([Feature.AI]));
      }
    );

    it.each([{ features: [Feature.DOCS] }, { features: [] }])(
      'honors an explicit feature override of $features',
      async ({ features }) => {
        const featuresCommand = new UserPreferencesCommand({
          packageManager: PackageManagerName.NPM,
          disableTelemetry: true,
          features,
        });

        const result = await featuresCommand.execute({
          ...defaultExecuteOptions,
          projectType: ProjectType.REACT_NATIVE,
          isAiAvailable: true,
        });

        expect(result.selectedFeatures).toEqual(new Set(features));
        expect(result.userDecidedFeatures).toEqual(new Set(Object.values(Feature)));
      }
    );
  });

  describe('React Native Web projects', () => {
    it.each([ProjectType.REACT_NATIVE_WEB, ProjectType.REACT_NATIVE_AND_RNW])(
      'offers the recommended configuration to existing users of %s',
      async (projectType) => {
        Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true });

        vi.mocked(prompt.select)
          .mockResolvedValueOnce(false) // not a new user
          .mockResolvedValueOnce('recommended'); // install type

        const result = await command.execute({
          ...defaultExecuteOptions,
          projectType,
        });

        expect(prompt.select).toHaveBeenCalledWith(
          expect.objectContaining({ message: 'What configuration should we install?' }),
          expect.anything()
        );
        expect(result.selectedFeatures).toEqual(
          new Set([Feature.DOCS, Feature.A11Y, Feature.TEST])
        );
        expect(result.userDecidedFeatures).toEqual(
          new Set([Feature.ONBOARDING, Feature.DOCS, Feature.A11Y, Feature.TEST])
        );
      }
    );
  });

  describe('executeUserPreferences helper', () => {
    it('should return a valid result', async () => {
      const commandOptions: CommandOptions = {
        packageManager: PackageManagerName.NPM,
        disableTelemetry: true,
      };

      const result = await executeUserPreferences({
        options: commandOptions,
        ...defaultExecuteOptions,
      });

      // Should return a valid result
      expect(result.selectedFeatures).toBeDefined();
      expect(result.newUser).toBeDefined();
    });
  });
});

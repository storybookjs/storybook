import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectType } from 'storybook/internal/cli';
import { PackageManagerName, getProcessAncestry } from 'storybook/internal/common';
import { MainFileEvaluationError, MainFileMissingError } from 'storybook/internal/server-errors';
import { getErrorHash, telemetry } from 'storybook/internal/telemetry';
import { Feature } from 'storybook/internal/types';

import { TelemetryService } from './TelemetryService.ts';

vi.mock('storybook/internal/common', { spy: true });
vi.mock('storybook/internal/telemetry', { spy: true });

describe('TelemetryService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(telemetry).mockResolvedValue(undefined);
    vi.mocked(getProcessAncestry).mockReturnValue([]);
  });

  describe('when telemetry is enabled', () => {
    let telemetryService: TelemetryService;

    beforeEach(() => {
      telemetryService = new TelemetryService();
    });

    it('should track new user check', async () => {
      await telemetryService.trackNewUserCheck(true);

      expect(telemetry).toHaveBeenCalledWith('init-step', {
        step: 'new-user-check',
        newUser: true,
      });
    });

    it('should track install type', async () => {
      await telemetryService.trackInstallType('recommended');

      expect(telemetry).toHaveBeenCalledWith('init-step', {
        step: 'install-type',
        installType: 'recommended',
      });
    });

    it('should track the skills step', async () => {
      await telemetryService.trackSkills({
        result: 'failed',
        source: 'ai-feature',
        exitCode: 1,
      });

      expect(telemetry).toHaveBeenCalledWith('init-step', {
        step: 'skills',
        result: 'failed',
        source: 'ai-feature',
        exitCode: 1,
      });
    });

    it('should track init event', async () => {
      const data = {
        projectType: ProjectType.REACT,
        features: {
          dev: true,
          docs: true,
          a11y: false,
          test: false,
          onboarding: true,
          ai: false,
        },
        newUser: true,
        skipInstall: false,
        packageManager: PackageManagerName.NPM,
        versionSpecifier: '8.0.0',
        cliIntegration: 'sv create',
      };

      await telemetryService.trackInit(data);

      expect(telemetry).toHaveBeenCalledWith('init', data, { configDir: undefined });
    });

    it('should track scaffolded event', async () => {
      const data = {
        packageManager: 'npm',
        projectType: 'react-vite-ts',
      };

      await telemetryService.trackScaffolded(data);

      expect(telemetry).toHaveBeenCalledWith('scaffolded-empty', data);
    });

    it('should track ai-prompt-nudge event with context when prompt was shown', async () => {
      await telemetryService.trackAiSetupNudge({ skipPrompt: false });

      expect(telemetry).toHaveBeenCalledWith('ai-prompt-nudge', {
        id: 'setup',
        origin: 'init',
        context: { skipPrompt: false },
      });
    });

    it('should track ai-prompt-nudge event with context when prompt was skipped', async () => {
      await telemetryService.trackAiSetupNudge({ skipPrompt: true });

      expect(telemetry).toHaveBeenCalledWith('ai-prompt-nudge', {
        id: 'setup',
        origin: 'init',
        context: { skipPrompt: true },
      });
    });

    it('should track prompt cancellation', async () => {
      await telemetryService.trackPromptCancel('new-user-check');

      expect(telemetry).toHaveBeenCalledWith(
        'canceled',
        { eventType: 'init', prompt: 'new-user-check' },
        { stripMetadata: true }
      );
    });
  });

  describe('trackInitWithContext', () => {
    it('should track init with version and CLI integration from ancestry', async () => {
      const telemetryService = new TelemetryService();
      const selectedFeatures = new Set([Feature.DOCS, Feature.A11Y, Feature.TEST]);

      vi.mocked(getProcessAncestry).mockReturnValue([
        { pid: 2, ppid: 1, command: 'npx storybook@8.0.5 init' },
      ]);

      await telemetryService.trackInitWithContext({
        projectType: ProjectType.REACT,
        selectedFeatures,
        newUser: true,
        skipInstall: true,
        packageManager: PackageManagerName.PNPM,
        configDir: '.rnstorybook',
      });

      expect(getProcessAncestry).toHaveBeenCalled();
      expect(telemetry).toHaveBeenCalledWith(
        'init',
        {
          projectType: ProjectType.REACT,
          features: {
            dev: true,
            docs: true,
            a11y: true,
            test: true,
            onboarding: false,
            ai: false,
          },
          newUser: true,
          skipInstall: true,
          packageManager: PackageManagerName.PNPM,
          versionSpecifier: '8.0.5',
          cliIntegration: undefined,
        },
        { configDir: '.rnstorybook' }
      );
    });

    it('should detect CLI integration from ancestry', async () => {
      const telemetryService = new TelemetryService();
      const selectedFeatures = new Set([]);

      vi.mocked(getProcessAncestry).mockReturnValue([
        { pid: 2, ppid: 1, command: 'sv create my-app' },
      ]);

      await telemetryService.trackInitWithContext({
        projectType: ProjectType.NEXTJS,
        selectedFeatures,
        newUser: false,
        skipInstall: false,
        packageManager: PackageManagerName.NPM,
      });

      expect(telemetry).toHaveBeenCalledWith(
        'init',
        expect.objectContaining({
          cliIntegration: 'sv create',
        }),
        { configDir: undefined }
      );
    });

    describe('when AI feature is selected', () => {
      it('should set ai: true when AI feature is selected', async () => {
        const telemetryService = new TelemetryService();
        const selectedFeatures = new Set([Feature.AI]);

        await telemetryService.trackInitWithContext({
          projectType: ProjectType.REACT,
          selectedFeatures,
          newUser: true,
          skipInstall: false,
          packageManager: PackageManagerName.NPM,
        });

        expect(telemetry).toHaveBeenCalledWith(
          'init',
          expect.objectContaining({
            features: expect.objectContaining({ ai: true }),
          }),
          { configDir: undefined }
        );
      });
    });
  });

  describe('trackMainConfigLoad', () => {
    it('tracks a main config that loads', async () => {
      await new TelemetryService().trackMainConfigLoad('.storybook', { config: { stories: [] } });

      expect(telemetry).toHaveBeenCalledWith(
        'init-step',
        { step: 'main-config', result: 'loaded' },
        { configDir: '.storybook' }
      );
    });

    it('tracks the error and its cause when the main config cannot be evaluated', async () => {
      const cause = Object.assign(
        new Error(
          "Cannot find package '@storybook/react-vite' imported from /home/ada/app/.storybook/main.ts"
        ),
        { code: 'ERR_MODULE_NOT_FOUND' }
      );
      const error = new MainFileEvaluationError({ location: '.storybook/main.ts', error: cause });

      await new TelemetryService().trackMainConfigLoad('.storybook', { error });

      expect(telemetry).toHaveBeenCalledWith(
        'init-step',
        {
          step: 'main-config',
          result: 'failed',
          name: 'SB_CORE-SERVER_0007 (MainFileEvaluationError)',
          code: 7,
          category: 'CORE-SERVER',
          causeName: 'Error',
          causeCode: 'ERR_MODULE_NOT_FOUND',
          errorHash: getErrorHash(error),
        },
        { configDir: '.storybook' }
      );
    });

    it('tracks an error without a cause when the main config is missing', async () => {
      await new TelemetryService().trackMainConfigLoad('.storybook', {
        error: new MainFileMissingError({ location: '.storybook' }),
      });

      expect(telemetry).toHaveBeenCalledWith(
        'init-step',
        expect.objectContaining({
          step: 'main-config',
          result: 'failed',
          name: 'SB_CORE-SERVER_0006 (MainFileMissingError)',
          causeName: undefined,
          causeCode: undefined,
        }),
        { configDir: '.storybook' }
      );
    });

    it('tracks a thrown value that is not an error', async () => {
      await new TelemetryService().trackMainConfigLoad('.storybook', { error: 'boom' });

      expect(telemetry).toHaveBeenCalledWith(
        'init-step',
        expect.objectContaining({ result: 'failed', name: undefined, errorHash: 'NO_MESSAGE' }),
        { configDir: '.storybook' }
      );
    });
  });
});

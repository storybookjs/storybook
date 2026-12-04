import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectType } from 'storybook/internal/cli';
import { getProcessAncestry } from 'storybook/internal/common';
import { telemetry } from 'storybook/internal/telemetry';
import { Feature } from 'storybook/internal/types';

import { TelemetryService } from './TelemetryService.ts';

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

      await telemetryService.trackInitWithContext(
        ProjectType.REACT,
        selectedFeatures,
        true,
        '.rnstorybook'
      );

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

      await telemetryService.trackInitWithContext(ProjectType.NEXTJS, selectedFeatures, false);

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

        await telemetryService.trackInitWithContext(ProjectType.REACT, selectedFeatures, true);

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
});

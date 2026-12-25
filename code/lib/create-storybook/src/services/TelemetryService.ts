import type { ProjectType, SkillsInstallResult } from 'storybook/internal/cli';
import {
  type PackageManagerName,
  getProcessAncestry,
  resolveStorybookVersionSpecifier,
} from 'storybook/internal/common';
import { MainFileEvaluationError } from 'storybook/internal/server-errors';
import { getErrorHash, telemetry } from 'storybook/internal/telemetry';
import { Feature, type StorybookConfig } from 'storybook/internal/types';

import type { TypeScriptDependencyResult } from '../commands/TypeScriptDependencyCommand.ts';
import { VersionService } from './VersionService.ts';

export type MainConfigLoad = { config: StorybookConfig } | { error: unknown };

/** Service for tracking telemetry events during Storybook initialization */
export class TelemetryService {
  private versionService = new VersionService();

  /** Track a new user check step */
  async trackNewUserCheck(newUser: boolean): Promise<void> {
    await telemetry('init-step', {
      step: 'new-user-check',
      newUser,
    });
  }

  /** Track install type selection */
  async trackInstallType(installType: 'recommended' | 'light'): Promise<void> {
    await telemetry('init-step', {
      step: 'install-type',
      installType,
    });
  }

  /** Track when a user accepts the AI setup nudge prompt */
  async trackAiSetupNudge(context: { skipPrompt: boolean }): Promise<void> {
    await telemetry('ai-prompt-nudge', {
      id: 'setup',
      origin: 'init',
      context,
    });
  }

  /** Track Playwright prompt decision (install | skip | aborted) */
  async trackPlaywrightPromptDecision(
    result: 'installed' | 'skipped' | 'aborted' | 'failed'
  ): Promise<void> {
    await telemetry('init-step', {
      step: 'playwright-install',
      result,
    });
  }

  async trackTypeScriptDependency(
    result: Exclude<TypeScriptDependencyResult, 'not-needed'>
  ): Promise<void> {
    await telemetry('init-step', {
      step: 'typescript-dependency',
      result,
    });
  }

  /** Track the outcome of the official Storybook skills install step */
  async trackSkills(result: SkillsInstallResult): Promise<void> {
    await telemetry('init-step', {
      step: 'skills',
      ...result,
    });
  }

  async trackMainConfigLoad(configDir: string, load: MainConfigLoad): Promise<void> {
    if ('config' in load) {
      await telemetry('init-step', { step: 'main-config', result: 'loaded' }, { configDir });
      return;
    }
    const { error } = load;
    const { name, code, category } =
      error instanceof Error ? (error as Error & { code?: unknown; category?: unknown }) : {};
    const cause = error instanceof MainFileEvaluationError ? error.data.error : undefined;
    await telemetry(
      'init-step',
      {
        step: 'main-config',
        result: 'failed',
        name,
        code,
        category,
        causeName: cause?.name,
        causeCode:
          cause && 'code' in cause && typeof cause.code === 'string' ? cause.code : undefined,
        errorHash: getErrorHash(error),
      },
      { configDir }
    );
  }

  /** Track the main init event with all metadata */
  async trackInit(
    data: {
      projectType: ProjectType;
      features: {
        dev: boolean;
        docs: boolean;
        a11y: boolean;
        test: boolean;
        onboarding: boolean;
        ai: boolean;
      };
      newUser: boolean;
      skipInstall: boolean;
      packageManager: PackageManagerName;
      versionSpecifier?: string;
      cliIntegration?: string;
    },
    options: { configDir?: string } = {}
  ): Promise<void> {
    // Pass configDir so metadata resolves `.rnstorybook` (RN) instead of defaulting to `.storybook`.
    await telemetry('init', data, { configDir: options.configDir });
  }

  /** Track empty directory scaffolding event */
  async trackScaffolded(data: { packageManager: string; projectType: string }): Promise<void> {
    await telemetry('scaffolded-empty', data);
  }

  /**
   * Track init with complete context including version and CLI integration from ancestry This
   * method encapsulates all telemetry gathering and tracking logic
   */
  async trackInitWithContext({
    projectType,
    selectedFeatures,
    newUser,
    skipInstall,
    packageManager,
    configDir,
  }: {
    projectType: ProjectType;
    selectedFeatures: Set<Feature>;
    newUser: boolean;
    skipInstall: boolean;
    packageManager: PackageManagerName;
    configDir?: string;
  }): Promise<void> {
    const versionSpecifier = resolveStorybookVersionSpecifier();
    const cliIntegration = this.versionService.getCliIntegrationFromAncestry(getProcessAncestry());

    // Create features object and track
    const telemetryFeatures = {
      dev: true, // Always true during init
      docs: selectedFeatures.has(Feature.DOCS),
      a11y: selectedFeatures.has(Feature.A11Y),
      test: selectedFeatures.has(Feature.TEST),
      onboarding: selectedFeatures.has(Feature.ONBOARDING),
      ai: selectedFeatures.has(Feature.AI),
    };

    await this.trackInit(
      {
        projectType,
        features: telemetryFeatures,
        newUser,
        skipInstall,
        packageManager,
        versionSpecifier,
        cliIntegration,
      },
      { configDir }
    );
  }

  async trackPromptCancel(prompt: string): Promise<void> {
    await telemetry('canceled', { eventType: 'init', prompt }, { stripMetadata: true });
  }
}

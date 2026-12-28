import type { ProjectType } from 'storybook/internal/cli';
import { type JsPackageManager } from 'storybook/internal/common';
import { type Feature, type SupportedLanguage } from 'storybook/internal/types';

import type { DependencyCollector } from '../dependency-collector.ts';
import { generatorRegistry } from '../generators/GeneratorRegistry.ts';
import { baseGenerator } from '../generators/baseGenerator.ts';
import type { CommandOptions, GeneratorModule, GeneratorOptions } from '../generators/types.ts';
import { AddonService } from '../services/index.ts';
import { TelemetryService } from '../services/TelemetryService.ts';
import type { FrameworkDetectionResult } from './FrameworkDetectionCommand.ts';

type ExecuteProjectGeneratorOptions = {
  projectType: ProjectType;
  language: SupportedLanguage;
  frameworkInfo: FrameworkDetectionResult;
  options: CommandOptions;
  selectedFeatures: Set<Feature>;
};

/**
 * Command for executing the project-specific generator
 *
 * Responsibilities:
 *
 * - Get generator module from registry
 * - Call generator's configure() to get framework-specific options
 * - Execute baseGenerator with complete configuration
 * - Determine Storybook command
 */
export class GeneratorExecutionCommand {
  /** Execute generator for the detected project type */
  constructor(
    private readonly dependencyCollector: DependencyCollector,
    private readonly jsPackageManager: JsPackageManager,
    private readonly addonService = new AddonService(),
    private readonly telemetryService = new TelemetryService()
  ) {}

  async execute({
    projectType,
    options,
    frameworkInfo,
    selectedFeatures,
    language,
  }: ExecuteProjectGeneratorOptions) {
    // Get and execute generator (supports both old and new style)
    const { postInstall, ...generatorResult } = await this.executeProjectGenerator({
      projectType,
      frameworkInfo,
      options,
      selectedFeatures,
      language,
    });

    // Determine Storybook command

    return {
      ...generatorResult,
      configDir: 'configDir' in generatorResult ? generatorResult.configDir : undefined,
      storybookCommand:
        generatorResult.storybookCommand !== undefined
          ? generatorResult.storybookCommand
          : this.jsPackageManager.getRunCommand('storybook'),
      /**
       * Hook to run after dependencies are installed. Optional — only the generators that need to do
       * something after `installDependencies` will set this.
       */
      postInstall,
    };
  }

  /** Execute the project-specific generator */
  private readonly executeProjectGenerator = async ({
    projectType,
    frameworkInfo,
    options,
    selectedFeatures,
    language,
  }: ExecuteProjectGeneratorOptions) => {
    const generator = generatorRegistry.get(projectType);

    if (!generator) {
      throw new Error(`No generator found for project type: ${projectType}`);
    }

    const npmOptions = {
      type: 'devDependencies' as const,
      skipInstall: options.skipInstall,
    };

    // All generators must be new-style modules with metadata + configure
    const generatorModule = generator as GeneratorModule;

    // Call configure function to get framework-specific options
    const frameworkOptions = await generatorModule.configure(this.jsPackageManager, {
      framework: frameworkInfo.framework,
      renderer: frameworkInfo.renderer,
      builder: frameworkInfo.builder,
      language,
      telemetryService: this.telemetryService,
      linkable: !!options.linkable,
      features: selectedFeatures,
      dependencyCollector: this.dependencyCollector,
      yes: options.yes,
    });

    const generatorOptions = {
      language,
      builder: frameworkInfo.builder,
      framework: frameworkInfo.framework,
      renderer: frameworkInfo.renderer,
      linkable: !!options.linkable,
      yes: !!options.yes,
      projectType,
      features: selectedFeatures,
      dependencyCollector: this.dependencyCollector,
    } as GeneratorOptions;

    const postInstall = generatorModule.postInstall
      ? async () => {
          await generatorModule.postInstall?.({ packageManager: this.jsPackageManager });
        }
      : undefined;

    if (frameworkOptions.skipGenerator) {
      if (generatorModule.postConfigure) {
        await generatorModule.postConfigure({ packageManager: this.jsPackageManager });
      }

      return {
        configDir: frameworkOptions.storybookConfigFolder,
        shouldRunDev: frameworkOptions.shouldRunDev,
        storybookCommand: frameworkOptions.storybookCommand,
        extraAddons: [],
        skippedBaseGenerator: true,
        postInstall,
      };
    }

    const extraAddons = this.addonService.getAddonsForFeatures(selectedFeatures);

    // Call baseGenerator with complete configuration
    const { postInstall: copyTemplates, ...generatorResult } = await baseGenerator(
      this.jsPackageManager,
      npmOptions,
      generatorOptions,
      {
        ...frameworkOptions,
        extraAddons: [...(frameworkOptions.extraAddons ?? []), ...extraAddons],
      }
    );

    if (generatorModule.postConfigure) {
      await generatorModule.postConfigure({ packageManager: this.jsPackageManager });
    }

    return {
      ...generatorResult,
      extraAddons,
      skippedBaseGenerator: false,
      postInstall: copyTemplates
        ? async () => {
            try {
              await copyTemplates();
            } finally {
              await postInstall?.();
            }
          }
        : postInstall,
    };
  };
}

export const executeGeneratorExecution = ({
  dependencyCollector,
  packageManager,
  ...options
}: ExecuteProjectGeneratorOptions & {
  dependencyCollector: DependencyCollector;
  packageManager: JsPackageManager;
}) => {
  return new GeneratorExecutionCommand(dependencyCollector, packageManager).execute(options);
};

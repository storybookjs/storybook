import {
  type JsPackageManager,
  effects,
  RENDERERS_WITH_TYPESCRIPT_DOCGEN,
  REACT_DOCGEN_FALLBACK_RANGE,
  getTypeScriptUpgradeForDocgen,
  isTypeScript71Stable,
  isTypeScriptUsableForDocgen,
  isCI,
  recommendedTypeScriptDocgenApis,
  typeScriptPackageForDocgen,
} from 'storybook/internal/common';
import {
  SVELTE_CONTENT_MAPPER_DEPENDENCY,
  SVELTE_CONTENT_MAPPER_HINT,
  addSvelteContentMapper,
  findSvelteTsconfigs,
  needsSvelteContentMapper,
} from 'storybook/internal/cli';
import { logger, prompt } from 'storybook/internal/node-logger';
import { TypeScriptWithoutCompilerApiError } from 'storybook/internal/server-errors';
import { type SupportedFramework, SupportedRenderer } from 'storybook/internal/types';

import { dirname, relative } from 'pathe';
import { normalize, coerce } from 'verkit';

import type { DependencyCollector } from '../dependency-collector.ts';
import type { CommandOptions } from '../generators/types.ts';
import { createPromptCancelOptions } from '../prompt-cancel.ts';
import { TelemetryService } from '../services/TelemetryService.ts';

export type TypeScriptDependencyResult =
  | 'added'
  | 'upgraded'
  | 'declined'
  | 'already-installed'
  | 'without-compiler-api'
  | 'not-needed';

type ExecuteTypeScriptDependencyParams = {
  packageManager: JsPackageManager;
  /** `null` for a native-only React Native project, which has no docgen. */
  framework: SupportedFramework | null;
  renderer: SupportedRenderer;
  dependencyCollector: DependencyCollector;
};

export class TypeScriptDependencyCommand {
  constructor(
    private readonly commandOptions: CommandOptions,
    private readonly telemetryService = new TelemetryService(),
    private readonly isInteractive = () =>
      !!process.stdin.isTTY && !!process.stdout.isTTY && !isCI()
  ) {}

  async execute({
    packageManager,
    framework,
    renderer,
    dependencyCollector,
  }: ExecuteTypeScriptDependencyParams): Promise<TypeScriptDependencyResult> {
    const { result, upgrade } = await this.decide(packageManager, framework, renderer);
    const added =
      result === 'added'
        ? typeScriptPackageForDocgen(recommendedTypeScriptDocgenApis(renderer))
        : undefined;
    if (added) {
      dependencyCollector.addDevDependencies([added]);
    }
    if (upgrade) {
      packageManager.upgradeDeclaredDependency(upgrade.to, upgrade.from);
    }
    if (needsSvelteContentMapper(renderer, added ?? upgrade?.to)) {
      dependencyCollector.addDevDependencies([SVELTE_CONTENT_MAPPER_DEPENDENCY]);
      await this.setUpSvelteContentMapper(packageManager);
    }
    if (result === 'without-compiler-api') {
      await this.warnTypeScriptWithoutCompilerApi(packageManager, renderer, dependencyCollector);
    }
    if (result !== 'not-needed') {
      await this.telemetryService.trackTypeScriptDependency(result);
    }
    return result;
  }

  private async decide(
    packageManager: JsPackageManager,
    framework: SupportedFramework | null,
    renderer: SupportedRenderer
  ): Promise<{
    result: TypeScriptDependencyResult;
    upgrade?: { from: string; to: string };
  }> {
    if (!framework || !RENDERERS_WITH_TYPESCRIPT_DOCGEN.includes(renderer)) {
      return { result: 'not-needed' };
    }

    const apis = recommendedTypeScriptDocgenApis(renderer);
    if (packageManager.isDependencyInstalled('typescript')) {
      const version = await this.getTypeScriptVersion(packageManager);
      if (version && !isTypeScriptUsableForDocgen(version, apis)) {
        const upgrade = getTypeScriptUpgradeForDocgen(apis);
        if (
          upgrade &&
          (await this.shouldInstallTypeScript(
            `TypeScript ${version} has no API that Storybook can use to read your component types for Controls and the Docs args table. TypeScript 7.1 and newer do. Do you want to upgrade to ${upgrade}${needsSvelteContentMapper(renderer, upgrade) ? ' and set up the Svelte content mapper' : ''}?`
          ))
        ) {
          return { result: 'upgraded', upgrade: { from: version, to: upgrade } };
        }
        return { result: 'without-compiler-api' };
      }
      return { result: 'already-installed' };
    }

    if (
      await this.shouldInstallTypeScript(
        'Storybook uses TypeScript to read your component types for Controls and the Docs args table, also in JavaScript projects. Do you want to install TypeScript?'
      )
    ) {
      return { result: 'added' };
    }
    logger.info(
      renderer === SupportedRenderer.REACT
        ? `Server-side docgen stays off until you add ${typeScriptPackageForDocgen(apis)} to your devDependencies. Until then, Controls and the Docs args table show no props.`
        : `Server-side docgen stays off until you add ${typeScriptPackageForDocgen(apis)} to your devDependencies.`
    );
    return { result: 'declined' };
  }

  private async getTypeScriptVersion(packageManager: JsPackageManager) {
    const specifier = await packageManager.getDeclaredVersionSpecifier('typescript');
    const version = specifier ? coerce(specifier) : null;
    return version ? (normalize(version) ?? undefined) : undefined;
  }

  private async warnTypeScriptWithoutCompilerApi(
    packageManager: JsPackageManager,
    renderer: SupportedRenderer,
    dependencyCollector: DependencyCollector
  ) {
    let builderDocgenFallback;
    if (renderer === SupportedRenderer.REACT) {
      let installed = packageManager.isDependencyInstalled('react-docgen');
      if (!installed && !isTypeScript71Stable()) {
        dependencyCollector.addDevDependencies([`react-docgen@${REACT_DOCGEN_FALLBACK_RANGE}`]);
        installed = true;
      }
      builderDocgenFallback = { packageName: 'react-docgen', installed };
    }
    const version = (await this.getTypeScriptVersion(packageManager)) ?? '';
    logger.warn(
      new TypeScriptWithoutCompilerApiError({
        version,
        apis: recommendedTypeScriptDocgenApis(renderer),
        builderDocgenFallback,
      }).message
    );
  }

  // TypeScript 7.1 reads `.svelte` files only through the Svelte content mapper.
  private async setUpSvelteContentMapper(packageManager: JsPackageManager) {
    const projectDir = dirname(packageManager.primaryPackageJson.packageJsonPath);
    try {
      const tsconfigs = await findSvelteTsconfigs(projectDir, {
        exists: effects.existsSync,
        read: effects.readFile,
      });
      if (tsconfigs.length === 0) {
        logger.warn(
          `Storybook found no tsconfig.json for the Svelte content mapper. ${SVELTE_CONTENT_MAPPER_HINT}`
        );
        return;
      }
      for (const tsconfig of tsconfigs) {
        const text = await effects.readFile(tsconfig);
        const updated = addSvelteContentMapper(text);
        if (updated !== text) {
          await effects.writeFile(tsconfig, updated);
        }
      }
      logger.info(
        `Added the Svelte content mapper to ${tsconfigs.map((tsconfig) => relative(projectDir, tsconfig)).join(', ')}.`
      );
    } catch (error) {
      logger.warn(
        `Storybook could not add the Svelte content mapper to your tsconfig: ${error instanceof Error ? error.message : String(error)}\n${SVELTE_CONTENT_MAPPER_HINT}`
      );
    }
  }

  private async shouldInstallTypeScript(message: string): Promise<boolean> {
    const { installTypescript, yes } = this.commandOptions;
    if (installTypescript !== undefined) {
      return installTypescript;
    }
    if (yes || !this.isInteractive()) {
      return true;
    }
    return prompt.confirm(
      { message, initialValue: true },
      createPromptCancelOptions(this.telemetryService, 'typescript-dependency')
    );
  }
}

export const executeTypeScriptDependency = ({
  options,
  ...params
}: ExecuteTypeScriptDependencyParams & { options: CommandOptions }) =>
  new TypeScriptDependencyCommand(options).execute(params);

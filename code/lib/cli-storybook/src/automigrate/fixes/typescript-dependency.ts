import {
  SVELTE_CONTENT_MAPPER_DEPENDENCY,
  SVELTE_CONTENT_MAPPER_HINT,
  addSvelteContentMapper,
  findSvelteTsconfigs,
  needsSvelteContentMapper,
} from 'storybook/internal/cli';
import {
  type JsPackageManager,
  RENDERERS_WITH_TYPESCRIPT_DOCGEN,
  effects,
  getTypeScriptUpgradeForDocgen,
  isTypeScriptUsableForDocgen,
  recommendedTypeScriptDocgenApis,
  typeScriptPackageForDocgen,
} from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';

import { dirname } from 'pathe';
import picocolors from 'picocolors';

import {
  RENDERERS_REQUIRING_TYPESCRIPT,
  getDocgenTypeScriptVersion,
} from '../helpers/docgen-typescript.ts';
import { getRendererName } from '../helpers/mainConfigFile.ts';
import { crossesVersionBoundary } from '../helpers/versionBoundary.ts';
import type { FixFiles } from '../fix-files.ts';
import type { CheckOptions, Fix } from '../types.ts';

/** The release in which the docgen packages and `typescript` became peer dependencies. */
const introducedIn = '11.0.0';

export const upgradesAcrossPeerChange = ({
  beforeVersion,
  storybookVersion,
  requested,
}: CheckOptions) =>
  requested ||
  (!!beforeVersion && crossesVersionBoundary(beforeVersion, storybookVersion, introducedIn));

// TypeScript 7.1 reads `.svelte` files only through the Svelte content mapper. This throws on a
// tsconfig that does not parse, so `run` calls it before it changes any dependency.
const stageSvelteContentMapper = async (packageManager: JsPackageManager, files: FixFiles) => {
  const projectDir = dirname(packageManager.primaryPackageJson.packageJsonPath);
  const tsconfigs = await findSvelteTsconfigs(projectDir, {
    exists: effects.existsSync,
    read: files.read,
  });
  if (tsconfigs.length === 0) {
    logger.warn(
      `Storybook found no tsconfig.json for the Svelte content mapper. ${SVELTE_CONTENT_MAPPER_HINT}`
    );
    return;
  }
  await files.edit(tsconfigs, addSvelteContentMapper);
};

const withSvelteContentMapper = (svelteContentMapper: boolean | undefined) =>
  svelteContentMapper ? ' and set up the Svelte content mapper' : '';

export const typescriptDependency: Fix<{ dependency: string; svelteContentMapper?: boolean }> = {
  id: 'typescript-dependency',
  link: 'https://storybook.js.org/docs/configure/integration/typescript',

  async check(options) {
    const { mainConfig, packageManager } = options;
    if (!upgradesAcrossPeerChange(options)) {
      return null;
    }
    const renderer = getRendererName(mainConfig);
    const needsTypeScript = !!renderer && RENDERERS_WITH_TYPESCRIPT_DOCGEN.includes(renderer);
    if (!needsTypeScript || packageManager.isDependencyInstalled('typescript')) {
      return null;
    }
    const dependency = typeScriptPackageForDocgen(recommendedTypeScriptDocgenApis(renderer));
    return needsSvelteContentMapper(renderer, dependency)
      ? { dependency, svelteContentMapper: true }
      : { dependency };
  },

  prompt(result) {
    return `Add ${result?.dependency ?? 'TypeScript'} to devDependencies${withSvelteContentMapper(result?.svelteContentMapper)}, so Storybook can read your component types for Controls and the Docs args table`;
  },

  async run({ packageManager, result, files }) {
    if (result.svelteContentMapper) {
      await stageSvelteContentMapper(packageManager, files);
    }
    await packageManager.addDependencies(
      { type: 'devDependencies', skipInstall: true },
      result.svelteContentMapper
        ? [result.dependency, SVELTE_CONTENT_MAPPER_DEPENDENCY]
        : [result.dependency]
    );
  },
};

const getUnusableTypeScript = async (options: CheckOptions) => {
  const renderer = getRendererName(options.mainConfig);
  if (!renderer || !RENDERERS_REQUIRING_TYPESCRIPT.includes(renderer)) {
    return undefined;
  }
  const docgenTypeScript = await getDocgenTypeScriptVersion(options);
  if (!docgenTypeScript || docgenTypeScript.specifier) {
    return undefined;
  }
  const { version } = docgenTypeScript;
  const apis = recommendedTypeScriptDocgenApis(renderer);
  return !isTypeScriptUsableForDocgen(version, apis) ? { version, apis, renderer } : undefined;
};

export const typescriptNativeApi: Fix<{
  version: string;
  dependency: string;
  svelteContentMapper?: boolean;
}> = {
  id: 'typescript-native-api',
  link: 'https://storybook.js.org/docs/configure/integration/typescript#typescript-7',

  async check(options) {
    const unusable = await getUnusableTypeScript(options);
    const dependency = unusable && getTypeScriptUpgradeForDocgen(unusable.apis);
    if (!dependency) {
      return null;
    }
    return needsSvelteContentMapper(unusable.renderer, dependency)
      ? { version: unusable.version, dependency, svelteContentMapper: true }
      : { version: unusable.version, dependency };
  },

  prompt(result) {
    return `TypeScript ${result?.version ?? '7.0'} has no API that Storybook can use to read your component types for Controls and the Docs args table. TypeScript 7.1 and newer do. Upgrade to ${picocolors.cyan(result?.dependency ?? 'typescript@^7.1')}${withSvelteContentMapper(result?.svelteContentMapper)}?`;
  },

  async run({ packageManager, result, files }) {
    if (result.svelteContentMapper) {
      await stageSvelteContentMapper(packageManager, files);
    }
    packageManager.upgradeDeclaredDependency(result.dependency, result.version);
    if (result.svelteContentMapper) {
      await packageManager.addDependencies({ type: 'devDependencies', skipInstall: true }, [
        SVELTE_CONTENT_MAPPER_DEPENDENCY,
      ]);
    }
  },
};

export const typescriptCompilerApi: Fix<{ version: string }> = {
  id: 'typescript-compiler-api',
  promptType: 'notification',
  link: 'https://storybook.js.org/docs/configure/integration/typescript#typescript-7',

  async check(options) {
    if (!upgradesAcrossPeerChange(options)) {
      return null;
    }
    const unusable = await getUnusableTypeScript(options);
    return unusable && !getTypeScriptUpgradeForDocgen(unusable.apis)
      ? { version: unusable.version }
      : null;
  },

  // The upgrade prints the full prompt only when it differs from the one-line hint without a result,
  // or when the fix is a notification.
  prompt(result) {
    if (!result) {
      return 'TypeScript 7 has no compiler API, so Storybook cannot read your component types. Install TypeScript 6 side by side.';
    }
    const native = `"@typescript/native": "npm:typescript@^${result.version}"`;
    const typescript = `"typescript": "npm:@typescript/typescript6@^6.0.2"`;
    return `TypeScript 7 has no compiler API, so Storybook cannot read your component types. In package.json, replace the ${picocolors.cyan('typescript')} devDependency with ${picocolors.cyan(native)} and ${picocolors.cyan(typescript)}. This is not automigrated.`;
  },
};

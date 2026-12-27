import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { ProjectType, copyTemplateFiles } from 'storybook/internal/cli';
import { getProjectRoot, versions } from 'storybook/internal/common';
import { CLI_COLORS, logger } from 'storybook/internal/node-logger';
import { SupportedBuilder, SupportedLanguage, SupportedRenderer } from 'storybook/internal/types';
import {
  applyPreviewImportsMap,
  RN_STORYBOOK_DIR,
} from '../../../../../core/src/shared/constants/config-folder.ts';

import * as find from 'empathic/find';
import { dedent } from 'ts-dedent';

import { defineGeneratorModule } from '../modules/GeneratorModule.ts';
import {
  generateReactNativeEntrypoint,
  type ReactNativeEntrypointTemplateVariant,
} from './generateEntrypoint.ts';
import {
  deriveStorybookPlatformScripts,
  type StorybookPlatformScriptDerivationResult,
} from './generateScripts.ts';
import {
  METRO_SETUP_DOCS_LINK,
  runMetroCodemodOrFallback,
  type MetroCodemodResult,
} from './metroConfig.ts';
import {
  REACT_NATIVE_ON_DEVICE_PACKAGES,
  resolveReactNativeOnDeviceVersion,
} from './onDevicePackages.ts';

let lastMetroCodemodResult: MetroCodemodResult | undefined;
let lastScriptDerivationResult: StorybookPlatformScriptDerivationResult | undefined;

export const detectReactNativeEntrypointTemplateVariant = (
  allDependencies: Record<string, string>
) => {
  if (allDependencies.expo || allDependencies['expo-router']) {
    return 'expo';
  }

  return 'default';
};

// The full UI's native dependencies. The RN CLI template renders `LiteUI` with `liteMode`, so it needs none.
const FULL_UI_PACKAGES = [
  'react-native-reanimated',
  'react-native-worklets',
  'react-native-gesture-handler',
  '@gorhom/bottom-sheet',
  'react-native-svg',
];

/** The native package versions the project's Expo SDK supports, as `npx expo install` reads them. */
const readExpoNativeVersions = async (cwd: string): Promise<Record<string, string>> => {
  const filePath = find.up(join('node_modules', 'expo', 'bundledNativeModules.json'), {
    cwd,
    last: getProjectRoot(),
  });
  try {
    if (filePath) {
      return JSON.parse(await readFile(filePath, 'utf-8'));
    }
  } catch (error) {
    logger.debug(`Could not read ${filePath}: ${error}`);
  }
  logger.warn(
    `Could not read your Expo SDK's native package versions, so the latest are added. Run ${CLI_COLORS.cta('npx expo install --fix')} after installing to align them.`
  );
  return {};
};

export default defineGeneratorModule({
  metadata: {
    projectType: ProjectType.REACT_NATIVE,
    renderer: SupportedRenderer.REACT,
    builderOverride: SupportedBuilder.WEBPACK5,
    framework: null,
  },
  configure: async (packageManager, context) => {
    const missingReactDom = !packageManager.getDependencyVersion('react-dom');
    const reactVersion = packageManager.getDependencyVersion('react');
    const dependencyCollector = context.dependencyCollector;
    const templateVariant: ReactNativeEntrypointTemplateVariant =
      detectReactNativeEntrypointTemplateVariant(packageManager.getAllDependencies());
    const isExpo = templateVariant === 'expo';
    const expoVersions = isExpo
      ? await readExpoNativeVersions(packageManager.primaryPackageJson.operationDir)
      : {};

    const peerDependencies = [
      'react-native-safe-area-context',
      '@react-native-async-storage/async-storage',
      '@react-native-community/datetimepicker',
      '@react-native-community/slider',
      ...(isExpo ? FULL_UI_PACKAGES : []),
    ]
      .filter((dep) => !packageManager.getDependencyVersion(dep))
      .map((dep) => (expoVersions[dep] ? `${dep}@${expoVersions[dep]}` : dep));

    const existingScripts = packageManager.primaryPackageJson.packageJson.scripts;
    const scriptDerivationResult = deriveStorybookPlatformScripts(
      existingScripts as Record<string, unknown> | undefined
    );
    lastScriptDerivationResult = scriptDerivationResult;

    const needsCrossEnv =
      Object.keys(scriptDerivationResult.scriptsToAdd).length > 0 &&
      !packageManager.getDependencyVersion('cross-env');

    const onDeviceVersion = await resolveReactNativeOnDeviceVersion(
      packageManager,
      versions.storybook
    );

    const packagesToResolve = [
      ...peerDependencies,
      ...(needsCrossEnv ? ['cross-env'] : []),
      ...REACT_NATIVE_ON_DEVICE_PACKAGES.map((packageName) => `${packageName}@^${onDeviceVersion}`),
      'storybook',
    ];

    const versionedPackages = await packageManager.getVersionedPackages(packagesToResolve);

    const packages: string[] = [
      ...versionedPackages,
      ...(missingReactDom && reactVersion ? [`react-dom@${reactVersion}`] : []),
    ];

    dependencyCollector.addDependencies(packages);

    // Add React Native specific scripts
    packageManager.addScripts({
      ...scriptDerivationResult.scriptsToAdd,
    });

    // Dual init sets a framework and maps the specifier to `.storybook` itself.
    if (context.framework == null) {
      const { packageJson, operationDir } = packageManager.primaryPackageJson;
      if (
        applyPreviewImportsMap(packageJson, join(RN_STORYBOOK_DIR, 'preview.tsx'), operationDir)
      ) {
        packageManager.writePackageJson(packageJson, operationDir);
      }
    }

    // Copy React Native templates
    await copyTemplateFiles({
      packageManager: packageManager as any,
      templateLocation: SupportedRenderer.REACT_NATIVE,
      templateVersion: onDeviceVersion,
      language: SupportedLanguage.TYPESCRIPT,
      destination: RN_STORYBOOK_DIR,
      features: context.features,
    });
    await generateReactNativeEntrypoint({ language: context.language, templateVariant });

    lastMetroCodemodResult = await runMetroCodemodOrFallback({
      packageManager,
      yes: !!context.yes,
      liteMode: !isExpo,
    });

    // React Native doesn't use baseGenerator - return special config
    return {
      // Signal to skip baseGenerator by returning minimal config
      storybookConfigFolder: RN_STORYBOOK_DIR,
      skipGenerator: true,
      storybookCommand: null,
      shouldRunDev: false, // React Native is started via platform scripts (see postConfigure), not `storybook dev`
    };
  },
  postConfigure: ({ packageManager }) => {
    const platformRunGuidance = (() => {
      const scriptNames = Object.keys(lastScriptDerivationResult?.scriptsToAdd ?? {});

      if (scriptNames.length === 0) {
        return 'No platform launch scripts could be generated automatically.';
      }

      return scriptNames
        .map((scriptName) => packageManager.getRunCommand(scriptName))
        .join('\n      ');
    })();

    const scriptWarningSummary = (() => {
      const missing = lastScriptDerivationResult?.missingBaseScripts ?? [];
      if (missing.length === 0) {
        return null;
      }

      return `Could not infer ${missing.join(', ')} app scripts from package.json. To launch Storybook manually, set STORYBOOK_ENABLED=true when running your app scripts.`;
    })();

    const metroCodemodSummary = (() => {
      if (!lastMetroCodemodResult) {
        return 'Metro config could not be evaluated automatically.';
      }

      if (lastMetroCodemodResult.status === 'updated') {
        return 'Metro config was updated automatically with withStorybook(...).';
      }

      if (lastMetroCodemodResult.status === 'already-configured') {
        return 'Metro config already appears to be configured for Storybook.';
      }

      if (lastMetroCodemodResult.status === 'skipped-existing-storybook-import') {
        return 'Metro config already contains Storybook imports, so auto-modification was skipped.';
      }

      if (lastMetroCodemodResult.status === 'fallback-commented') {
        return 'Metro config could not be transformed automatically; guidance was added to your Metro config file.';
      }

      return 'No Metro config file was selected; please update Metro manually.';
    })();

    const liteMode =
      detectReactNativeEntrypointTemplateVariant(packageManager.getAllDependencies()) !== 'expo';
    const metroStatus = lastMetroCodemodResult?.status;
    // A config wrapped earlier lacks `liteMode`, which the RN CLI template now relies on.
    const showWithStorybookManualSnippet =
      !lastMetroCodemodResult ||
      metroStatus === 'fallback-commented' ||
      metroStatus === 'skipped-missing-file' ||
      (liteMode && metroStatus !== 'updated');

    const mayNeedFollowUp = !!scriptWarningSummary || showWithStorybookManualSnippet;

    logger.log(dedent`
      ${CLI_COLORS.success('Storybook for React Native has been configured.')}

      ${mayNeedFollowUp ? `${CLI_COLORS.info('If anything below could not be applied automatically, follow the guidance or the docs link.')}\n` : ''}
      Storybook run scripts:

      ${CLI_COLORS.cta(' ' + platformRunGuidance + ' ')}

      Metro config status:

      ${CLI_COLORS.info(' ' + metroCodemodSummary + ' ')}

      ${
        showWithStorybookManualSnippet
          ? dedent`
      If your Metro config still needs wiring${liteMode ? ', or lacks `{ liteMode: true }`' : ''}, wrap the default export with withStorybook:

      ${CLI_COLORS.info(' ' + "const { withStorybook } = require('@storybook/react-native/withStorybook');" + ' ')}
      ${CLI_COLORS.info(' ' + `module.exports = withStorybook(defaultConfig${liteMode ? ', { liteMode: true }' : ''});` + ' ')}
      `
          : ''
      }
      ${scriptWarningSummary ? `${CLI_COLORS.warning(scriptWarningSummary)}\n` : ''}

      For more details go to:
      ${METRO_SETUP_DOCS_LINK}
    `);
  },
});

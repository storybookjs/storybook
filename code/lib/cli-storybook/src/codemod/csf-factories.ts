import { existsSync, realpathSync } from 'node:fs';

import {
  getFrameworkPackageName,
  optionalEnvToBoolean,
  syncStorybookAddons,
} from 'storybook/internal/common';
import { logger, prompt } from 'storybook/internal/node-logger';

import { dirname, join, normalize, relative, resolve } from 'pathe';
import picocolors from 'picocolors';
import { dedent } from 'ts-dedent';

import {
  applyPreviewImportsMap,
  hasSiblingReactNativeConfig,
  isReactNativeStorybookPath,
  previewFileForImports,
  previewImportTarget,
} from '../../../../core/src/shared/constants/config-folder.ts';
import { type FileInfo, runCodemod } from '../automigrate/codemod.ts';
import type { CommandFix } from '../automigrate/types.ts';
import { configToCsfFactory } from './helpers/config-to-csf-factory.ts';
import { storyToCsfFactory } from './helpers/story-to-csf-factory.ts';
import { svelteCsfToCsfFactory } from './helpers/svelte-csf-to-csf-factory.ts';
import csf2To3 from './transforms/csf-2-to-3.ts';

export async function storyToCsf4(
  info: FileInfo,
  options: Parameters<typeof storyToCsfFactory>[1]
) {
  if (info.path.endsWith('.svelte')) {
    return svelteCsfToCsfFactory(info, options);
  }
  // A story csf-2-to-3 refuses, such as one with a namespace import, can already be CSF 3.
  const source = await csf2To3(info, { keepStoryTypes: true }).catch((error) => {
    logger.debug(`csf-2-to-3 skipped ${info.path}: ${String(error)}`);
    return info.source;
  });
  const output = await storyToCsfFactory({ ...info, source }, options);
  // The factory returns its input when it skips a file. Don't write that half-migrated input.
  return output === source ? info.source : output;
}

// Not recursive: sandboxes symlink the monorepo template stories into these folders.
export const SANDBOX_STORIES_GLOB =
  '{stories,src/stories}/{Button,Header,Page,button,header,page}.stories.*';

const LISTED_SKIPPED_STORIES = 10;

async function runStoriesCodemod({
  dryRun,
  glob,
  storiesPaths,
  isOutsidePreviewPackage,
  ...codemodOptions
}: {
  dryRun: boolean | undefined;
  useSubPathImports: boolean;
  previewConfigPath: string;
  glob: string | undefined;
  storiesPaths: string[];
  isOutsidePreviewPackage: (file: string) => boolean;
}): Promise<string[]> {
  const skippedStories: string[] = [];
  const transform = (info: FileInfo) => {
    if (isOutsidePreviewPackage(info.path)) {
      skippedStories.push(info.path);
      return info.source;
    }
    return storyToCsf4(info, codemodOptions);
  };
  const inSandbox = optionalEnvToBoolean(process.env.IN_STORYBOOK_SANDBOX) ?? false;
  const storiesGlob = glob ?? (inSandbox ? SANDBOX_STORIES_GLOB : undefined);

  if (storiesGlob !== undefined) {
    logger.step('Applying codemod on your stories, this might take some time...');
    await runCodemod(storiesGlob, transform, { dryRun });
    return skippedStories;
  }

  const storyFiles = [...new Set(storiesPaths)].filter(
    (file) => !file.endsWith('.mdx') && !normalize(file).includes('/node_modules/')
  );

  if (storyFiles.length === 0) {
    logger.warn(
      'The stories field of your main config matches no story files, so no stories were migrated.'
    );
    return skippedStories;
  }

  logger.step('Applying codemod on your stories, this might take some time...');
  await runCodemod(storyFiles, transform, { dryRun });
  return skippedStories;
}

function packageDirOf(file: string): string | undefined {
  for (let dir = dirname(resolve(file)); ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'package.json'))) {
      return dir;
    }
    if (dirname(dir) === dir) {
      return undefined;
    }
  }
}

function warnSkippedStories(stories: string[], packageJsonPath: string) {
  const listed = [...stories]
    .sort()
    .slice(0, LISTED_SKIPPED_STORIES)
    .map((story) => `  - ${normalize(relative(process.cwd(), story))}`);
  if (stories.length > listed.length) {
    listed.push(`  - and ${stories.length - listed.length} more`);
  }
  logger.warn(
    [
      `Left ${stories.length} story ${stories.length === 1 ? 'file' : 'files'} unchanged, because ${stories.length === 1 ? 'its' : 'their'} nearest package.json is not ${normalize(packageJsonPath)}:`,
      ...listed,
      `Converted stories import '#.storybook/preview', which only resolves where that package.json is the nearest one.`,
      'Unconverted stories keep working next to the converted ones.',
    ].join('\n')
  );
}

export const csfFactories: CommandFix = {
  id: 'csf-factories',
  promptType: 'command',
  async run({
    dryRun,
    mainConfig,
    mainConfigPath,
    previewConfigPath,
    packageManager,
    configDir,
    storiesPaths,
    yes,
    glob,
  }) {
    const inSandbox = optionalEnvToBoolean(process.env.IN_STORYBOOK_SANDBOX) ?? false;
    const isReactNativePreview =
      isReactNativeStorybookPath(previewConfigPath) ||
      isReactNativeStorybookPath(configDir) ||
      hasSiblingReactNativeConfig(configDir, existsSync);
    // React Native always uses the documented specifier so Metro can alias it.
    let useSubPathImports = inSandbox || isReactNativePreview;

    if (!yes && !inSandbox && !isReactNativePreview) {
      // prompt whether the user wants to use imports map
      logger.logBox(dedent`
        The CSF 4 format can benefit from using absolute imports of your ${picocolors.cyan(previewConfigPath && normalize(previewConfigPath))} file. We can configure that for you, using subpath imports (a node standard), by adjusting the imports property of your package.json.
        
        However, we cannot broadly recommend it for all projects, because it might not work in some monorepo setups or if you have an outdated tsconfig, use custom paths, or have type alias plugins configured in your project. You can always rerun this codemod and select another option to update your code later.
        
        More info: ${picocolors.yellow('https://storybook.js.org/docs/writing-stories/csf/?ref=upgrade#subpath-imports')}
      `);

      useSubPathImports = await prompt.select<boolean>({
        message: 'Which import type would you like to use for your story files?',
        options: [
          {
            label: "Relative imports (import preview from '../../.storybook/preview')",
            value: false,
          },
          { label: "Subpath imports (import preview from '#.storybook/preview')", value: true },
        ],
      });
    }

    const { packageJson, operationDir } = packageManager.primaryPackageJson;
    let isOutsidePreviewPackage = (_file: string) => false;

    if (isReactNativePreview) {
      const nativePreviewFile = previewConfigPath ?? join(configDir, 'preview.tsx');
      const previewFile = previewFileForImports(nativePreviewFile, existsSync);
      if (previewImportTarget(previewFile, operationDir) == null) {
        useSubPathImports = false;
      } else {
        // The imports map of this package.json cannot route a story of another package.
        // Story paths arrive as real paths, so a config dir reached through a link must too.
        const previewPackageDir = resolve(realpathSync(operationDir));
        isOutsidePreviewPackage = (file) => packageDirOf(file) !== previewPackageDir;
        if (applyPreviewImportsMap(packageJson, previewFile, operationDir)) {
          logger.step(
            `${dryRun ? 'Would add an imports map in' : 'Adding imports map in'} ${picocolors.cyan(normalize(packageManager.primaryPackageJson.packageJsonPath))}`
          );
          if (!dryRun) {
            packageManager.writePackageJson(packageJson, operationDir);
          }
        }
      }
    } else if (useSubPathImports && !packageJson.imports?.['#*']) {
      logger.step(
        `Adding imports map in ${picocolors.cyan(normalize(packageManager.primaryPackageJson.packageJsonPath))}`
      );
      packageJson.imports = {
        ...packageJson.imports,
        '#*': ['./*', './*.ts', './*.tsx', './*.js', './*.jsx'],
      };
      packageManager.writePackageJson(packageJson, operationDir);
    }

    const skippedStories = await runStoriesCodemod({
      dryRun,
      useSubPathImports,
      previewConfigPath: previewConfigPath!,
      glob,
      storiesPaths,
      isOutsidePreviewPackage,
    });

    if (skippedStories.length > 0) {
      warnSkippedStories(skippedStories, packageManager.primaryPackageJson.packageJsonPath);
    }

    logger.step('Applying codemod on your main config...');
    const frameworkPackage =
      getFrameworkPackageName(mainConfig, configDir) ?? '@storybook/your-framework-here';
    await runCodemod([mainConfigPath!], (fileInfo) =>
      configToCsfFactory(fileInfo, { configType: 'main', frameworkPackage }, { dryRun })
    );

    logger.step('Applying codemod on your preview config...');
    await runCodemod([previewConfigPath!], (fileInfo) =>
      configToCsfFactory(fileInfo, { configType: 'preview', frameworkPackage }, { dryRun })
    );

    await syncStorybookAddons(mainConfig, previewConfigPath!, configDir);

    logger.logBox(
      dedent`
          You can now run Storybook with the new CSF 4 format.
          
          For more info, check out the docs:
          ${picocolors.yellow('https://storybook.js.org/docs/writing-stories/csf/upgrade?ref=upgrade')}
        `
    );
  },
};

import { existsSync, readFileSync, realpathSync } from 'node:fs';

import {
  getFrameworkPackageName,
  optionalEnvToBoolean,
  syncStorybookAddons,
} from 'storybook/internal/common';
import { SourceEditor } from 'storybook/internal/csf-tools';
import { logger, prompt } from 'storybook/internal/node-logger';

import { dirname, join, normalize, relative, resolve } from 'pathe';
import picocolors from 'picocolors';
import { dedent } from 'ts-dedent';

import {
  DOCUMENTED_PREVIEW_IMPORT,
  applyPreviewImportsMap,
  hasSiblingReactNativeConfig,
  isReactNativeStorybookPath,
  previewFileForImports,
  previewImportTarget,
} from '../../../../core/src/shared/constants/config-folder.ts';
import { type FileInfo, findFiles, runCodemod } from '../automigrate/codemod.ts';
import type { CommandFix } from '../automigrate/types.ts';
import { configToCsfFactory } from './helpers/config-to-csf-factory.ts';
import { STORY_FILE_IMPORT } from './helpers/csf-factories-utils.ts';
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

const LISTED_STORIES = 10;

interface StoriesLeft {
  outside: string[];
  linked: string[];
}

async function runStoriesCodemod({
  dryRun,
  glob,
  storiesPaths,
  previewPackageDir,
  ...codemodOptions
}: {
  dryRun: boolean | undefined;
  useSubPathImports: boolean;
  previewConfigPath: string;
  glob: string | undefined;
  storiesPaths: string[];
  previewPackageDir: string | undefined;
}): Promise<StoriesLeft> {
  const transform = (info: FileInfo) => storyToCsf4(info, codemodOptions);
  const inSandbox = optionalEnvToBoolean(process.env.IN_STORYBOOK_SANDBOX) ?? false;
  const storiesGlob = glob ?? (inSandbox ? SANDBOX_STORIES_GLOB : undefined);
  const storyFiles =
    storiesGlob === undefined
      ? [...new Set(storiesPaths)].filter(
          (file) => !file.endsWith('.mdx') && !normalize(file).includes('/node_modules/')
        )
      : await findFiles(storiesGlob);

  if (storyFiles.length === 0) {
    if (storiesGlob !== undefined) {
      // runCodemod reports a glob that matches no files, and throws.
      await runCodemod(storiesGlob, transform, { dryRun });
    }
    logger.warn(
      'The stories field of your main config matches no story files, so no stories were migrated.'
    );
    return { outside: [], linked: [] };
  }

  const left =
    previewPackageDir === undefined
      ? { outside: [], linked: [] }
      : storiesLeftUnchanged(storyFiles, previewPackageDir);
  const leftFiles = new Set([...left.outside, ...left.linked]);
  const convertible = storyFiles.filter((file) => !leftFiles.has(file));

  if (convertible.length > 0) {
    logger.step('Applying codemod on your stories, this might take some time...');
    await runCodemod(convertible, transform, { dryRun });
  }
  return left;
}

// A converted story reads `Story.input.args` of the stories it imports, and an unconverted one
// reads `Story.args`, so stories that import each other are converted together or not at all.
function storiesLeftUnchanged(storyFiles: string[], previewPackageDir: string): StoriesLeft {
  const realPaths = new Map(storyFiles.map((file) => [file, resolve(realpathSync.native(file))]));
  const fileByStem = new Map([...realPaths].map(([file, real]) => [storyStem(real), file]));
  const links = new Map(storyFiles.map((file) => [file, [] as string[]]));
  for (const [file, real] of realPaths) {
    for (const source of storyImportsOf(real)) {
      const target = source.startsWith('.')
        ? fileByStem.get(storyStem(resolve(dirname(real), source)))
        : undefined;
      if (target !== undefined) {
        links.get(file)!.push(target);
        links.get(target)!.push(file);
      }
    }
  }

  const outside = storyFiles.filter(
    (file) => packageDirOf(realPaths.get(file)!) !== previewPackageDir
  );
  const left = new Set(outside);
  for (const file of left) {
    links.get(file)!.forEach((linked) => left.add(linked));
  }
  return { outside, linked: [...left].filter((file) => !outside.includes(file)) };
}

function storyStem(file: string) {
  return file.replace(/\.stories\.[^./]+$/, '.stories');
}

function storyImportsOf(file: string): string[] {
  try {
    return new SourceEditor(readFileSync(file, 'utf-8'), file).program.body.flatMap((node) =>
      node.type === 'ImportDeclaration' && STORY_FILE_IMPORT.test(String(node.source.value))
        ? [String(node.source.value)]
        : []
    );
  } catch {
    return [];
  }
}

function packageDirOf(file: string): string | undefined {
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'package.json'))) {
      return dir;
    }
    if (dirname(dir) === dir) {
      return undefined;
    }
  }
}

function listStories(stories: string[]) {
  const listed = [...stories]
    .sort()
    .slice(0, LISTED_STORIES)
    .map((story) => `  - ${normalize(relative(process.cwd(), story))}`);
  if (stories.length > listed.length) {
    listed.push(`  - and ${stories.length - listed.length} more`);
  }
  return listed;
}

function warnStoriesLeft(
  { outside, linked }: StoriesLeft,
  packageJsonPath: string,
  dryRun = false
) {
  const storyFiles = (count: number) => `${count} story ${count === 1 ? 'file' : 'files'}`;
  logger.warn(
    [
      `${dryRun ? 'Would leave' : 'Left'} ${storyFiles(outside.length)} unchanged, because ${outside.length === 1 ? 'its' : 'their'} nearest package.json is not ${normalize(packageJsonPath)}:`,
      ...listStories(outside),
      ...(linked.length > 0
        ? [
            `${dryRun ? 'Would also leave' : 'Also left'} ${storyFiles(linked.length)} unchanged, because ${linked.length === 1 ? 'it imports' : 'they import'} stories from those files or ${linked.length === 1 ? 'is' : 'are'} imported by them:`,
            ...listStories(linked),
          ]
        : []),
      `Converted stories import '${DOCUMENTED_PREVIEW_IMPORT}', which only resolves where that package.json is the nearest one.`,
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

    const { packageJson, operationDir, packageJsonPath } = packageManager.primaryPackageJson;
    const addImportsMap = () => {
      logger.step(
        `${dryRun ? 'Would add an imports map in' : 'Adding imports map in'} ${picocolors.cyan(normalize(packageJsonPath))}`
      );
      if (!dryRun) {
        packageManager.writePackageJson(packageJson, operationDir);
      }
    };
    let previewPackageDir: string | undefined;

    if (isReactNativePreview) {
      const nativePreviewFile = previewConfigPath ?? join(configDir, 'preview.tsx');
      const previewFile = previewFileForImports(nativePreviewFile, existsSync);
      if (previewImportTarget(previewFile, operationDir) == null) {
        useSubPathImports = false;
      } else {
        // The imports map of this package.json cannot route a story of another package.
        // Story paths are compared as real paths, so a config dir reached through a link must be too.
        previewPackageDir = resolve(realpathSync.native(operationDir));
        if (applyPreviewImportsMap(packageJson, previewFile, operationDir)) {
          addImportsMap();
        }
      }
    } else if (useSubPathImports && !packageJson.imports?.['#*']) {
      packageJson.imports = {
        ...packageJson.imports,
        '#*': ['./*', './*.ts', './*.tsx', './*.js', './*.jsx'],
      };
      addImportsMap();
    }

    const storiesLeft = await runStoriesCodemod({
      dryRun,
      useSubPathImports,
      previewConfigPath: previewConfigPath!,
      glob,
      storiesPaths,
      previewPackageDir,
    });

    if (storiesLeft.outside.length > 0) {
      warnStoriesLeft(storiesLeft, packageJsonPath, dryRun);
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

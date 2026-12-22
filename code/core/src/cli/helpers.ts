// eslint-disable-next-line local-rules/project-writes-through-effects -- `storybook init` copies its templates with these, and has no dry run
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
// eslint-disable-next-line local-rules/project-writes-through-effects -- `storybook init` copies its templates with these, and has no dry run
import { cp, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';

import {
  type JsPackageManager,
  type PackageJson,
  frameworkToRenderer,
} from 'storybook/internal/common';
import { logger } from 'storybook/internal/node-logger';
import {
  type SupportedFramework,
  SupportedLanguage,
  type SupportedRenderer,
} from 'storybook/internal/types';
import { Feature } from 'storybook/internal/types';

import picocolors from 'picocolors';
import { normalize, coerce } from 'verkit';
import stripJsonComments from 'strip-json-comments';

import { getRendererDir } from './dirs.ts';

export function readFileAsJson(jsonPath: string, allowComments?: boolean) {
  const filePath = resolve(jsonPath);
  if (!existsSync(filePath)) {
    return false;
  }

  const fileContent = readFileSync(filePath, 'utf8');
  const jsonContent = allowComments ? stripJsonComments(fileContent) : fileContent;

  try {
    return JSON.parse(jsonContent);
  } catch (e) {
    logger.error(picocolors.red(`Invalid json in file: ${filePath}`));
    throw e;
  }
}

export const writeFileAsJson = (jsonPath: string, content: unknown) => {
  const filePath = resolve(jsonPath);
  if (!existsSync(filePath)) {
    return false;
  }

  writeFileSync(filePath, `${JSON.stringify(content, null, 2)}\n`);
  return true;
};

export function addToDevDependenciesIfNotPresent(
  packageJson: PackageJson,
  name: string,
  packageVersion: string
) {
  if (!packageJson.dependencies?.[name] && !packageJson.devDependencies?.[name]) {
    if (packageJson.devDependencies) {
      packageJson.devDependencies[name] = packageVersion;
    } else {
      packageJson.devDependencies = {
        [name]: packageVersion,
      };
    }
  }
}

export function copyTemplate(templateRoot: string, destination = '.') {
  const templateDir = resolve(templateRoot, `template-csf/`);

  if (!existsSync(templateDir)) {
    throw new Error(`Couldn't find template dir`);
  }

  cpSync(templateDir, destination, { recursive: true });
}

type CopyTemplateFilesOptions = {
  packageManager: JsPackageManager;
  templateLocation: SupportedFramework | SupportedRenderer;
  templateVersion?: string;
  language: SupportedLanguage;
  commonAssetsDir?: string;
  destination?: string;
  features: Set<Feature>;
};

/**
 * Return the installed version of a package, or the coerced version specifier from package.json if
 * it's a dependency but not installed (e.g. in a fresh project)
 */
export async function getVersionSafe(packageManager: JsPackageManager, packageName: string) {
  try {
    let version = await packageManager.getInstalledVersion(packageName);
    if (!version) {
      const deps = packageManager.getAllDependencies();
      const versionSpecifier = deps[packageName];
      version = versionSpecifier ?? '';
    }
    const coerced = coerce(version, { includePrerelease: true });
    return coerced ? (normalize(coerced) ?? undefined) : undefined;
  } catch (err) {
    // fall back to no version
  }
  return undefined;
}

export const cliStoriesTargetPath = async () => {
  if (existsSync('./src')) {
    return './src/stories';
  }
  return './stories';
};

async function copiedDestinations(
  sourceDir: string,
  destinationDir: string,
  filter: (file: string) => boolean
) {
  const copied: string[] = [];

  const walk = async (directory: string) => {
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      const sourcePath = join(directory, entry.name);
      if (entry.isDirectory()) {
        await walk(sourcePath);
      } else if (filter(sourcePath)) {
        copied.push(join(destinationDir, relative(sourceDir, sourcePath)));
      }
    }
  };

  try {
    await walk(sourceDir);
  } catch {
    return [];
  }

  return copied;
}

export async function copyTemplateFiles({
  packageManager,
  templateLocation,
  templateVersion,
  language,
  destination,
  commonAssetsDir,
  features,
}: CopyTemplateFilesOptions) {
  const languageFolderMapping: Record<SupportedLanguage | 'typescript', string> = {
    [SupportedLanguage.JAVASCRIPT]: 'js',
    [SupportedLanguage.TYPESCRIPT]: 'ts',
  };
  const templatePath = async () => {
    const baseDir = await getRendererDir(packageManager, templateLocation, templateVersion);

    if (!baseDir) {
      return null;
    }

    const assetsDir = join(baseDir, 'template', 'cli');

    const assetsLanguage = join(assetsDir, languageFolderMapping[language]);
    const assetsJS = join(assetsDir, languageFolderMapping[SupportedLanguage.JAVASCRIPT]);
    const assetsTS = join(assetsDir, languageFolderMapping.typescript);

    // Ideally use the assets that match the language & version.
    if (existsSync(assetsLanguage)) {
      return assetsLanguage;
    }
    // Fallback further to TS (for backwards compatibility purposes)
    if (existsSync(assetsTS)) {
      return assetsTS;
    }
    // Fallback further to JS
    if (existsSync(assetsJS)) {
      return assetsJS;
    }
    // As a last resort, look for the root of the asset directory
    if (existsSync(assetsDir)) {
      return assetsDir;
    }
    throw new Error(`Unsupported renderer: ${templateLocation} (${baseDir})`);
  };

  const destinationPath = destination ?? (await cliStoriesTargetPath());
  const filter = (file: string) => features.has(Feature.DOCS) || !file.endsWith('.mdx');
  const copied: string[] = [];
  if (commonAssetsDir) {
    copied.push(...(await copiedDestinations(commonAssetsDir, destinationPath, filter)));
    await cp(commonAssetsDir, destinationPath, { recursive: true, filter });
  }
  const tmpPath = await templatePath();

  if (tmpPath) {
    copied.push(...(await copiedDestinations(tmpPath, destinationPath, filter)));
    await cp(tmpPath, destinationPath, { recursive: true, filter });
  }

  if (commonAssetsDir && features.has(Feature.DOCS)) {
    const rendererType = frameworkToRenderer[templateLocation] || 'react';

    await adjustTemplate(join(destinationPath, 'Configure.mdx'), { renderer: rendererType });
  }

  return copied;
}

export async function adjustTemplate(templatePath: string, templateData: Record<string, any>) {
  // for now, we're just doing a simple string replace
  // in the future we might replace this with a proper templating engine
  let template = await readFile(templatePath, { encoding: 'utf8' });

  Object.keys(templateData).forEach((key) => {
    template = template.replaceAll(`{{${key}}}`, `${templateData[key]}`);
  });

  await writeFile(templatePath, template);
}

export function hasStorybookDependencies(packageManager: JsPackageManager) {
  const currentPackageDeps = packageManager.getAllDependencies();

  return Object.keys(currentPackageDeps).some((dep) => dep.includes('storybook'));
}

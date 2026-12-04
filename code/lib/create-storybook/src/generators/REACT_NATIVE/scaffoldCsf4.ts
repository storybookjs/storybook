import { readdir } from 'node:fs/promises';

import { effects } from 'storybook/internal/common';

import {
  DOCUMENTED_PREVIEW_IMPORT,
  RN_FRAMEWORK_PACKAGE,
} from '../../../../../core/src/shared/constants/config-folder.ts';
import { storybookConfigExtensions } from '../../../../../core/src/shared/constants/extensions.ts';

import { join } from 'pathe';

import { collectStoryFiles, previewImportFromStory } from '../csf-factories.ts';

// `@storybook/cli` depends on `create-storybook`, so this stays dynamic.
const configToCsfFactoryModule = () =>
  import('../../../../cli-storybook/src/codemod/helpers/config-to-csf-factory.ts');
const storyToCsfFactoryModule = () =>
  import('../../../../cli-storybook/src/codemod/helpers/story-to-csf-factory.ts');

function configFileName(
  entries: { name: string; isFile: () => boolean }[],
  kind: 'main' | 'preview'
) {
  return storybookConfigExtensions
    .map((extension) => `${kind}${extension}`)
    .find((name) => entries.some((entry) => entry.isFile() && entry.name === name));
}

async function writeIfChanged(filePath: string, next: string) {
  const current = await effects.readFile(filePath);
  if (next !== current) {
    await effects.writeFile(filePath, next);
  }
}

function withRelativePreviewImport(source: string, storyPath: string, previewConfigPath: string) {
  const relativePath = previewImportFromStory(storyPath, previewConfigPath);
  return source
    .replaceAll(`'${DOCUMENTED_PREVIEW_IMPORT}'`, `'${relativePath}'`)
    .replaceAll(`"${DOCUMENTED_PREVIEW_IMPORT}"`, `"${relativePath}"`);
}

// Copied on-device examples are CSF 3. Rewrite them to CSF 4 stories that import preview relatively.
export async function scaffoldReactNativeCsf4(destination: string) {
  let entries;

  try {
    entries = await readdir(destination, { withFileTypes: true });
  } catch {
    return;
  }

  const mainName = configFileName(entries, 'main');
  const previewName = configFileName(entries, 'preview');
  const storyFiles = await collectStoryFiles(destination);

  if (!mainName && !previewName && storyFiles.length === 0) {
    return;
  }

  const { configToCsfFactory } = await configToCsfFactoryModule();
  const { storyToCsfFactory } = await storyToCsfFactoryModule();

  const convertConfig = async (fileName: string, configType: 'main' | 'preview') => {
    const filePath = join(destination, fileName);
    const source = await effects.readFile(filePath);
    const converted = await configToCsfFactory(
      { path: filePath, source },
      { configType, frameworkPackage: RN_FRAMEWORK_PACKAGE }
    );
    await writeIfChanged(filePath, converted);
  };

  if (mainName) {
    await convertConfig(mainName, 'main');
  }
  if (previewName) {
    await convertConfig(previewName, 'preview');
  }
  if (!previewName) {
    return;
  }

  const previewConfigPath = join(destination, previewName);

  await Promise.all(
    storyFiles.map(async (filePath) => {
      const source = await effects.readFile(filePath);
      const converted = await storyToCsfFactory(
        { path: filePath, source },
        { useSubPathImports: false, previewConfigPath }
      );
      await writeIfChanged(
        filePath,
        withRelativePreviewImport(converted, filePath, previewConfigPath)
      );
    })
  );
}

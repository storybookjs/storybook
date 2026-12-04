import { effects } from 'storybook/internal/common';

import { RN_FRAMEWORK_PACKAGE } from '../../../../../core/src/shared/constants/config-folder.ts';
import { storybookConfigExtensions } from '../../../../../core/src/shared/constants/extensions.ts';

import { basename, dirname } from 'pathe';

import { rewriteCopiedStoryPreviewImports } from '../csf-factories.ts';

const STORY_FILE = /\.(stories|story)\.(js|jsx|ts|tsx|mjs|mts|mjsx|mtsx|svelte)$/;

// `@storybook/cli` depends on `create-storybook`, so this stays dynamic.
const configToCsfFactoryModule = () =>
  import('../../../../cli-storybook/src/codemod/helpers/config-to-csf-factory.ts');
const storyToCsfFactoryModule = () =>
  import('../../../../cli-storybook/src/codemod/helpers/story-to-csf-factory.ts');

function configFile(files: readonly string[], destination: string, kind: 'main' | 'preview') {
  return files.find(
    (file) =>
      dirname(file) === destination &&
      storybookConfigExtensions.some((extension) => basename(file) === `${kind}${extension}`)
  );
}

async function writeConverted(filePath: string, source: string, converted: string) {
  if (converted !== source) {
    await effects.writeFile(filePath, converted);
  }
}

// Only the files this init run copied. A later init must not rewrite stories the user added.
export async function scaffoldReactNativeCsf4(destination: string, copiedFiles: readonly string[]) {
  const mainFile = configFile(copiedFiles, destination, 'main');
  const previewFile = configFile(copiedFiles, destination, 'preview');
  const storyFiles = copiedFiles.filter((file) => STORY_FILE.test(file));

  if (!mainFile && !previewFile && storyFiles.length === 0) {
    return;
  }

  const { configToCsfFactory } = await configToCsfFactoryModule();
  const { storyToCsfFactory } = await storyToCsfFactoryModule();

  const convertConfig = async (filePath: string, configType: 'main' | 'preview') => {
    const source = await effects.readFile(filePath);
    const converted = await configToCsfFactory(
      { path: filePath, source },
      { configType, frameworkPackage: RN_FRAMEWORK_PACKAGE }
    );
    await writeConverted(filePath, source, converted);
  };

  if (mainFile) {
    await convertConfig(mainFile, 'main');
  }
  if (!previewFile) {
    return;
  }

  await convertConfig(previewFile, 'preview');

  await Promise.all(
    storyFiles.map(async (filePath) => {
      const source = await effects.readFile(filePath);
      const converted = await storyToCsfFactory(
        { path: filePath, source },
        { useSubPathImports: false, previewConfigPath: previewFile }
      );
      await writeConverted(filePath, source, converted);
    })
  );

  await rewriteCopiedStoryPreviewImports({
    destination,
    previewConfigPath: previewFile,
    files: storyFiles,
  });
}

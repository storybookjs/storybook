import { effects } from 'storybook/internal/common';

import { RN_FRAMEWORK_PACKAGE } from '../../../../../core/src/shared/constants/config-folder.ts';
import { storybookConfigExtensions } from '../../../../../core/src/shared/constants/extensions.ts';

import { basename, dirname } from 'pathe';

import { rewritePreviewImport } from '../csf-factories.ts';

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

function withPreviewAddons(source: string) {
  if (/\baddons\s*:/.test(source)) {
    return source;
  }
  return source.replace(/definePreview\(\s*\{/, 'definePreview({\n  addons: [],');
}

type ConvertedFile = {
  filePath: string;
  source: string;
  converted: string;
};

async function writeConverted(files: readonly ConvertedFile[]) {
  for (const { filePath, source, converted } of files) {
    if (converted !== source) {
      await effects.writeFile(filePath, converted);
    }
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

  const convertConfig = async (
    filePath: string,
    configType: 'main' | 'preview'
  ): Promise<ConvertedFile> => {
    const source = await effects.readFile(filePath);
    const converted = await configToCsfFactory(
      { path: filePath, source },
      { configType, frameworkPackage: RN_FRAMEWORK_PACKAGE }
    );
    return {
      filePath,
      source,
      converted: configType === 'preview' ? withPreviewAddons(converted) : converted,
    };
  };

  const pending: ConvertedFile[] = [];

  if (mainFile) {
    pending.push(await convertConfig(mainFile, 'main'));
  }
  if (!previewFile) {
    await writeConverted(pending);
    return;
  }

  pending.push(await convertConfig(previewFile, 'preview'));
  pending.push(
    ...(await Promise.all(
      storyFiles.map(async (filePath) => {
        const source = await effects.readFile(filePath);
        const converted = rewritePreviewImport(
          await storyToCsfFactory(
            { path: filePath, source },
            { useSubPathImports: false, previewConfigPath: previewFile }
          ),
          filePath,
          previewFile
        );
        return { filePath, source, converted };
      })
    ))
  );

  await writeConverted(pending);
}

import { readdir, readFile, writeFile } from 'node:fs/promises';

import {
  DOCUMENTED_PREVIEW_IMPORT,
  RN_FRAMEWORK_PACKAGE,
} from '../../../../../core/src/shared/constants/config-folder.ts';
import { storybookConfigExtensions } from '../../../../../core/src/shared/constants/extensions.ts';

import { join } from 'pathe';

import { previewImportFromStory } from '../csf-factories.ts';

const STORY_FILE = /\.(stories|story)\.(js|jsx|ts|tsx|mjs|mts|mjsx|mtsx|svelte)$/;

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

async function collectStoryFiles(directory: string): Promise<string[]> {
  let entries;

  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return [];
  }

  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectStoryFiles(fullPath)));
    } else if (STORY_FILE.test(entry.name)) {
      files.push(fullPath);
    }
  }

  return files;
}

async function writeIfChanged(filePath: string, next: string) {
  const current = await readFile(filePath, 'utf8');
  if (next !== current) {
    await writeFile(filePath, next);
  }
}

function withRelativePreviewImport(source: string, storyPath: string, previewConfigPath: string) {
  const relativePath = previewImportFromStory(storyPath, previewConfigPath);
  return source
    .replaceAll(`'${DOCUMENTED_PREVIEW_IMPORT}'`, `'${relativePath}'`)
    .replaceAll(`"${DOCUMENTED_PREVIEW_IMPORT}"`, `"${relativePath}"`);
}

// A decorator parameter named Story is a value. An unused `type Story` alias beside it is not.
function dropUnusedStoryAlias(source: string) {
  if (!/^type Story = .*;$/m.test(source)) {
    return source;
  }

  const withoutAlias = source.replace(/^type Story = .*;\n?/m, '').replace(/\n{3,}/g, '\n\n');
  if (/:\s*Story\b/.test(withoutAlias)) {
    return source;
  }

  const withoutImports = withoutAlias.replace(/^import .*$/gm, '');
  if (/\bStoryObj\b/.test(withoutImports)) {
    return withoutAlias;
  }

  return withoutAlias
    .replace(/^import type \{ StoryObj \} from ['"][^'"]+['"];\n?/m, '')
    .replace(
      /^import type \{([^}]+)\} from (['"][^'"]+['"];)\n?/m,
      (line, specifiers: string, from: string) => {
        const names = specifiers
          .split(',')
          .map((part) => part.trim())
          .filter(Boolean);
        const kept = names.filter((name) => name !== 'StoryObj');
        if (kept.length === names.length) {
          return line;
        }
        if (kept.length === 0) {
          return '';
        }
        return `import type { ${kept.join(', ')} } from ${from}\n`;
      }
    );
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
    const source = await readFile(filePath, 'utf8');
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
      const source = await readFile(filePath, 'utf8');
      const converted = await storyToCsfFactory(
        { path: filePath, source },
        { useSubPathImports: false, previewConfigPath }
      );
      await writeIfChanged(
        filePath,
        dropUnusedStoryAlias(withRelativePreviewImport(converted, filePath, previewConfigPath))
      );
    })
  );
}

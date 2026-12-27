import { readdir, readFile, writeFile } from 'node:fs/promises';

import { dirname, join, parse, relative, resolve } from 'pathe';

const CLI_STORY_FILE = /\.(stories|story)\.(js|jsx|ts|tsx|mjs|mts|mjsx|mtsx|svelte)$/;
const PREVIEW_IMPORT = /from (['"])[^'"]*\.storybook\/preview\1/g;

async function collectStoryFiles(directory: string): Promise<string[]> {
  const collected: string[] = [];
  let entries;

  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return collected;
  }

  for (const entry of entries) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      collected.push(...(await collectStoryFiles(fullPath)));
    } else if (CLI_STORY_FILE.test(entry.name)) {
      collected.push(fullPath);
    }
  }

  return collected;
}

export function previewImportFromStory(storyPath: string, previewConfigPath: string): string {
  const relativePath = relative(dirname(resolve(storyPath)), resolve(previewConfigPath));
  const { dir, name } = parse(relativePath);
  const previewPath = dir ? `${dir}/${name}` : name;
  return previewPath.startsWith('.') ? previewPath : `./${previewPath}`;
}

// Native CSF4 templates ship `../../.storybook/preview` for `src/stories`.
export async function rewriteCopiedStoryPreviewImports({
  destination,
  previewConfigPath,
}: {
  destination: string;
  previewConfigPath: string;
}) {
  const absolutePreviewConfigPath = resolve(previewConfigPath);
  const storyFiles = await collectStoryFiles(destination);

  await Promise.all(
    storyFiles.map(async (filePath) => {
      const source = await readFile(filePath, 'utf8');
      const importPath = previewImportFromStory(filePath, absolutePreviewConfigPath);
      const rewritten = source.replace(PREVIEW_IMPORT, `from '${importPath}'`);

      if (rewritten !== source) {
        await writeFile(filePath, rewritten);
      }
    })
  );
}

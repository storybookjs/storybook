import { readdir } from 'node:fs/promises';

import { effects } from 'storybook/internal/common';
import { SupportedFramework } from 'storybook/internal/types';

import { dirname, join, parse, relative, resolve } from 'pathe';

const CLI_STORY_FILE = /\.(stories|story)\.(js|jsx|ts|tsx|mjs|mts|mjsx|mtsx|svelte)$/;
const PREVIEW_IMPORT = /from (['"])[^'"]*\.storybook\/preview\1/g;

export function supportsCsfFactories(framework: SupportedFramework): boolean {
  switch (framework) {
    case SupportedFramework.ANGULAR:
    case SupportedFramework.ANGULAR_VITE:
    case SupportedFramework.NEXTJS:
    case SupportedFramework.NEXTJS_VITE:
    case SupportedFramework.REACT_NATIVE_WEB_VITE:
    case SupportedFramework.REACT_VITE:
    case SupportedFramework.REACT_WEBPACK5:
    case SupportedFramework.SVELTE_VITE:
    case SupportedFramework.SVELTEKIT:
    case SupportedFramework.TANSTACK_REACT:
    case SupportedFramework.VUE3_VITE:
    case SupportedFramework.WEB_COMPONENTS_VITE:
    case SupportedFramework.REACT_RSBUILD:
    case SupportedFramework.VUE3_RSBUILD:
    case SupportedFramework.WEB_COMPONENTS_RSBUILD:
    case SupportedFramework.ASTRO:
    case SupportedFramework.SOLID:
      return true;
    // On-device React Native has no SupportedFramework case. Its generator rewrites the copied templates.
    // no definePreview, and no tracker for adding it
    case SupportedFramework.EMBER:
    // no definePreview, and no tracker for adding it
    case SupportedFramework.HTML_VITE:
    // no definePreview, and no tracker for adding it
    case SupportedFramework.PREACT_VITE:
    // no definePreview, and no tracker for adding it
    case SupportedFramework.SERVER_WEBPACK5:
    // no definePreview, and no tracker for adding it
    case SupportedFramework.HTML_RSBUILD:
    // https://github.com/nuxt-modules/storybook/issues/1097 — re-exports Vue definePreview; still no ./node defineMain
    case SupportedFramework.NUXT:
    // https://github.com/literalpie/storybook-framework-qwik/issues/96 — no factories yet
    case SupportedFramework.QWIK:
    // @analogjs/storybook-angular exports no defineMain from ./node
    case SupportedFramework.ANALOG:
      return false;
    default: {
      const exhaustive: never = framework;
      return exhaustive;
    }
  }
}

export async function collectStoryFiles(directory: string): Promise<string[]> {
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

export function rewritePreviewImport(
  source: string,
  storyPath: string,
  previewConfigPath: string
): string {
  const importPath = previewImportFromStory(storyPath, previewConfigPath);
  return source.replace(PREVIEW_IMPORT, `from '${importPath}'`);
}

// Native CSF4 templates ship `../../.storybook/preview` for `src/stories`.
export async function rewriteCopiedStoryPreviewImports({
  destination,
  previewConfigPath,
  files,
}: {
  destination: string;
  previewConfigPath: string;
  files?: readonly string[];
}) {
  const absolutePreviewConfigPath = resolve(previewConfigPath);
  const storyFiles = files
    ? files.filter((file) => CLI_STORY_FILE.test(file))
    : await collectStoryFiles(destination);

  await Promise.all(
    storyFiles.map(async (filePath) => {
      const source = await effects.readFile(filePath);
      const rewritten = rewritePreviewImport(source, filePath, absolutePreviewConfigPath);

      if (rewritten !== source) {
        await effects.writeFile(filePath, rewritten);
      }
    })
  );
}

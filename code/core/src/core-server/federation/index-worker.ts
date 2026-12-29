import { createRequire, enableCompileCache } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import type { LocalIndex } from './registry.ts';

// Share compiled code across workers without sharing evaluated config, presets or module state.
enableCompileCache();

// Resolve the child's installation, including its framework and custom indexers, in its own cwd.
async function inspect(): Promise<LocalIndex> {
  const local = createRequire(resolve('package.json'));
  const configDir = resolve('.storybook');
  const { loadMainConfig, normalizeStories } = await import(
    pathToFileURL(local.resolve('storybook/internal/common')).href
  );
  const config = await loadMainConfig({ configDir });
  const projects = config.features?.experimental_federation ? (config.projects ?? []) : [];
  if (
    projects.length &&
    (!config.stories || (Array.isArray(config.stories) && !config.stories.length))
  )
    return { projects };
  const { buildIndex, buildIndexWithSpecifiers } = await import(
    pathToFileURL(local.resolve('storybook/internal/core-server')).href
  );
  if (buildIndexWithSpecifiers) {
    return { projects, ...(await buildIndexWithSpecifiers({ configDir })) };
  }
  // Older installations expose only the index. Watch their declarative story patterns.
  const specifiers = Array.isArray(config.stories)
    ? normalizeStories(config.stories, { configDir, workingDir: process.cwd() })
    : [];
  return { projects, index: await buildIndex({ configDir }), specifiers };
}

inspect()
  .then((result) => process.send!(result, () => process.exit(0)))
  .catch((error) => {
    process.send!({ failure: String(error) }, () => process.exit(1));
  });

import { logger } from 'storybook/internal/node-logger';
import type { NormalizedStoriesSpecifier, StoryIndex } from 'storybook/internal/types';

import { watchStorySpecifiers } from '../utils/watch-story-specifiers.ts';
import { indexLocalProject } from './registry.ts';

export function watchLocalIndex(
  root: string,
  specifiers: NormalizedStoriesSpecifier[],
  publish: (index: StoryIndex) => void,
  inspect = indexLocalProject
) {
  const controller = new AbortController();
  const { signal } = controller;
  let pending = false;
  let running = false;

  async function refresh() {
    if (running || signal.aborted) return;
    running = true;
    try {
      while (pending && !signal.aborted) {
        pending = false;
        try {
          const { index } = await inspect(root, signal);
          // Edits during indexing require another pass. Never publish an intermediate snapshot.
          if (index && !pending && !signal.aborted) publish(index);
        } catch (error) {
          if (!signal.aborted)
            logger.warn(`Keeping the last story index for ${root}: ${String(error)}`);
        }
      }
    } finally {
      running = false;
    }
  }

  const stop = watchStorySpecifiers(specifiers, { workingDir: root }, () => {
    pending = true;
    queueMicrotask(refresh);
  });
  return async () => {
    controller.abort();
    await stop();
  };
}

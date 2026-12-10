import { logger } from 'storybook/internal/client-logger';
import type { CleanupCallback } from 'storybook/internal/csf';
import type { StoryContext } from 'storybook/internal/types';
import { shouldSkipStoryDocsEmit } from '../../../../docs-tools/storyDocsCodePanel.ts';

import { emitTransformCode, getService } from 'storybook/preview-api';

import { argChanges } from '../../../../docs-tools/snippetTemplate.ts';
import { argsReachManager } from './live-snippet.ts';

export { shouldSkipStoryDocsEmit };

// The first emit of each version of a story loads its component's story docs; the server keeps
// them current after that. Keyed on the story's parameters, which an args change keeps and a hot
// update replaces.
const loads = new WeakMap<object, Promise<unknown>>();

// The latest emit of each story. Each emit waits for the one before it, so with an async
// `transform` the story page, which shows the last one, ends on the newest args.
const emits = new Map<string, Promise<unknown>>();

// The stories whose last emit stands in for the service's markup on the story page.
const overridden = new Set<string>();

const notEmitted = (storyId: string) => (error: unknown) =>
  logger.debug(`Story docs snippet for ${storyId} not emitted: ${String(error)}`);

/**
 * Preview `beforeEach` hook of a story page. The docs page and the story page ask the story-docs
 * service how a story is drawn themselves, so most stories emit nothing. The hook emits a story's
 * markup via {@link emitTransformCode} only where the preview alone can make it: with a
 * `parameters.docs.source.transform`, with args the channel cannot carry to the manager, and in a
 * preview another Storybook composes, whose manager has no service of this one to ask. That emit
 * stands in for the service's markup on the story page.
 */
export function storyDocsSourceBeforeEach(context: StoryContext): CleanupCallback | void {
  if (
    !globalThis.FEATURES?.docgenServer ||
    // A docs page runs the `transform` itself, and reads the args where they are.
    context.viewMode === 'docs' ||
    shouldSkipStoryDocsEmit(context.parameters)
  ) {
    return;
  }

  const storyId = context.id;
  const storyArgs = { unmappedArgs: context.unmappedArgs, initialArgs: context.initialArgs };
  const argsLost = !argsReachManager(storyArgs);
  // The manager of another Storybook loads this preview with the id it gave it.
  const composed = new URLSearchParams(globalThis.location?.search).has('refId');
  if (!argsLost && !composed && !context.parameters?.docs?.source?.transform) {
    // The manager reads the args again: an emit without markup takes back the one that stood in.
    // One that is still on its way says only when it is done whether it stood in.
    const pending = emits.get(storyId);
    if (pending || overridden.has(storyId)) {
      void Promise.resolve(pending)
        .then(() =>
          overridden.delete(storyId) ? emitTransformCode(undefined, context) : undefined
        )
        .catch(notEmitted(storyId));
    }
    return;
  }

  const service = (() => {
    try {
      return getService('core/story-docs', { internal: true });
    } catch {
      return undefined;
    }
  })();
  if (!service) {
    return;
  }

  let cancelled = false;
  let load = loads.get(context.parameters);
  if (!load) {
    load = service.queries.storyDocs.loaded({ id: storyId.split('--')[0]!, scope: 'all' });
    loads.set(context.parameters, load);
    // A failed load is tried again on the next render.
    load.catch(() => loads.delete(context.parameters));
  }
  // Nothing here is awaited: the story renders at once, and leaving it does not wait for a
  // `transform`. The emit is a nicety, so it never rejects into the story's play function.
  const emit: Promise<unknown> = Promise.all([load, emits.get(storyId)])
    .then(() => {
      const { markup } = service.queries.liveSnippet.get({
        storyId,
        ...argChanges(storyArgs),
      });
      // Without markup, the story page shows the story's source as written by itself.
      if (cancelled || markup === undefined) {
        return;
      }
      overridden.add(storyId);
      // A provider prints its markup as it reads by itself, so nothing formats it.
      return emitTransformCode(markup, context, { previewOnly: argsLost, format: false });
    })
    .catch(notEmitted(storyId));
  emits.set(storyId, emit);
  void emit.finally(() => {
    if (emits.get(storyId) === emit) {
      emits.delete(storyId);
    }
  });

  // A slow load does not emit after the story is torn down.
  return () => {
    cancelled = true;
  };
}

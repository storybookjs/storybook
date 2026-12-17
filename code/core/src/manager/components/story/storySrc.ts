import { buildArgsParam } from 'storybook/internal/router';
import type { Args, Globals, StoryId } from 'storybook/internal/types';

import type { API } from 'storybook/manager-api';

export type StoryMode = 'live' | 'static';

export interface StorySrcOptions {
  args?: Args;
  globals?: Globals;
  refId?: string;
}

/** The preview URL the frame of one story instance boots with. */
export function getStorySrc(
  api: Pick<API, 'getStoryHrefs'>,
  id: StoryId,
  mode: StoryMode,
  { args, globals, refId }: StorySrcOptions = {}
): string {
  const argsParam = buildArgsParam(undefined, args ?? {});
  const globalsParam = globals ? buildArgsParam(undefined, globals) : '';
  const { previewHref } = api.getStoryHrefs(id, {
    inheritArgs: false,
    queryParams: {
      ...(argsParam && { args: argsParam }),
      ...(globalsParam && { globals: globalsParam }),
    },
    ...(globals && { inheritGlobals: false }),
    ...(refId && { refId }),
    ...(mode === 'static' ? { embed: true, freeze: true } : {}),
  });
  // The href of a composed Storybook leaves globals out; an instance's own belong in it.
  return refId && globalsParam ? `${previewHref}&globals=${globalsParam}` : previewHref;
}

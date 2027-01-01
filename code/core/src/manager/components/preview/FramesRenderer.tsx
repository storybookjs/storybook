import type { FC } from 'react';
import React, { Fragment, useRef } from 'react';

import { Button } from 'storybook/internal/components';

import type { Combo } from 'storybook/manager-api';
import { Consumer } from 'storybook/manager-api';
import { type CSSObject, Global, styled } from 'storybook/theming/emotion';

import { Viewport } from './Viewport.tsx';
import type { FramesRendererProps } from './utils/types.tsx';

const getActive = (refId: FramesRendererProps['refId'], refs: FramesRendererProps['refs']) => {
  if (refId && refs[refId]?.url) {
    return `storybook-ref-${refId}`;
  }

  return 'storybook-preview-iframe';
};

const SkipToSidebarLink = styled(Button)(({ theme }) => ({
  display: 'none',
  '@media (min-width: 600px)': {
    position: 'absolute',
    display: 'block',
    top: 10,
    right: 15,
    padding: '10px 15px',
    fontSize: theme.typography.size.s1,
    transform: 'translateY(-100px)',
    '&:focus': {
      transform: 'translateY(0)',
      zIndex: 1,
    },
  },
}));

const whenSidebarIsVisible = ({ api, state }: Combo) => ({
  isFullscreen: api.getIsFullscreen(),
  isNavShown: api.getNavAvailability() === 'shown',
  selectedStoryId: state.storyId,
});

const styles: CSSObject = {
  '#root [data-is-storybook="false"]': {
    display: 'none',
  },
  '#root [data-is-storybook="true"]': {
    display: 'block',
  },
};

export const FramesRenderer: FC<FramesRendererProps> = ({
  api,
  refs,
  scale,
  viewMode = 'story',
  refId,
  queryParams = {},
  storyId = '*',
}) => {
  const version = refs[refId]?.version;
  const active = getActive(refId, refs);
  const { current: frames } = useRef<
    Record<string, { src: string; url?: string; version?: string }>
  >({});

  if (!frames['storybook-preview-iframe']) {
    // The local preview iframe must always use the host's own URL, so pass `refId: undefined`
    // explicitly. Passing the current story's `refId` makes getStoryHrefs return the composed
    // ref's iframe URL, and since this is only set once, the local frame would stay stuck on
    // the ref's Storybook when a ref story is loaded first (#34553).
    // A removed ref's story may not exist locally. Ask the host to select its first entry.
    const hostStoryId = refId && !refs[refId]?.url ? '*' : storyId;
    frames['storybook-preview-iframe'] = {
      src: api.getStoryHrefs(hostStoryId, {
        queryParams: { ...queryParams, ...(version && { version }) },
        refId: undefined,
        viewMode,
      }).previewHref,
    };
  }

  Object.values(refs).forEach((ref) => {
    const id = `storybook-ref-${ref.id}`;
    // A failed document cannot recover just because the index request succeeded.
    const retryingFailedFrame =
      ref.indexLoading && (ref.previewFailed || (ref.indexError && !ref.previewInitialized));
    if (ref.indexAccessDenied || retryingFailedFrame) {
      delete frames[id];
      return;
    }
    const frame = frames[id];
    if (frame && frame.url === ref.url && frame.version === ref.version) return;
    // A background frame for a previous version can still send events under the same ref ID.
    delete frames[id];
    if (ref.url && (ref.type === 'auto-inject' || ref.id === refId)) {
      const { url, version } = ref;
      const { previewHref } = api.getStoryHrefs(storyId, {
        queryParams: { ...queryParams, ...(version && { version }) },
        refId: ref.id,
        viewMode,
      });
      frames[id] = { src: previewHref, url, version };
    }
  });

  return (
    <Fragment>
      <Global styles={styles} />
      <Consumer filter={whenSidebarIsVisible}>
        {({ isFullscreen, isNavShown, selectedStoryId }) => {
          if (isFullscreen || !isNavShown || !selectedStoryId) {
            return null;
          }
          return (
            <SkipToSidebarLink ariaLabel={false} asChild>
              <a href={`#${selectedStoryId}`} tabIndex={0}>
                Skip to sidebar
              </a>
            </SkipToSidebarLink>
          );
        }}
      </Consumer>
      {Object.entries(frames).map(([id, { src }]) => (
        <Viewport
          key={JSON.stringify([id, src])}
          id={id}
          src={src}
          active={id === active}
          scale={scale}
        />
      ))}
    </Fragment>
  );
};

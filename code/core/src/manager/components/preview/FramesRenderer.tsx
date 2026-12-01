import type { FC, MouseEvent } from 'react';
import React, { Fragment, useRef } from 'react';

import { Button } from 'storybook/internal/components';

import type { API, Combo } from 'storybook/manager-api';
import { Consumer } from 'storybook/manager-api';
import { type CSSObject, Global, styled } from 'storybook/theming/emotion';

import { focusableUIElements } from '../../../manager-api/modules/layout.ts';
import { Viewport } from './Viewport.tsx';
import type { FramesRendererProps } from './utils/types.tsx';

const getActive = (refId: FramesRendererProps['refId'], refs: FramesRendererProps['refs']) => {
  if (refId && refs[refId]) {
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

const focusSidebar = (api: API, event: MouseEvent<HTMLAnchorElement>) => {
  event.preventDefault();
  api.focusOnUIElement(focusableUIElements.sidebarRegion, {
    forceFocus: true,
  });
};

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
  const { current: frames } = useRef<Record<string, string>>({});

  const refsToLoad = Object.values(refs).filter((ref) => {
    return ref.type === 'auto-inject' || ref.id === refId;
  }, {});

  if (!frames['storybook-preview-iframe']) {
    // The local preview iframe must always use the host's own URL, so pass `refId: undefined`
    // explicitly. Passing the current story's `refId` makes getStoryHrefs return the composed
    // ref's iframe URL, and since this is only set once, the local frame would stay stuck on
    // the ref's Storybook when a ref story is loaded first (#34553).
    frames['storybook-preview-iframe'] = api.getStoryHrefs(storyId, {
      queryParams: { ...queryParams, ...(version && { version }) },
      refId: undefined,
      viewMode,
    }).previewHref;
  }

  refsToLoad.forEach((ref) => {
    const id = `storybook-ref-${ref.id}`;
    if (!frames[id]?.startsWith(`${ref.url.replace(/\/?$/, '/')}iframe.html`)) {
      frames[id] = api.getStoryHrefs(storyId, {
        queryParams: { ...queryParams, ...(version && { version }) },
        refId: ref.id,
        viewMode,
      }).previewHref;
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
              <a
                href={`#${focusableUIElements.sidebarRegion}`}
                tabIndex={0}
                onClick={(event) => focusSidebar(api, event)}
              >
                Skip to sidebar
              </a>
            </SkipToSidebarLink>
          );
        }}
      </Consumer>
      {Object.entries(frames).map(([id, src]) => (
        <Viewport key={id} id={id} src={src} active={id === active} scale={scale} />
      ))}
    </Fragment>
  );
};

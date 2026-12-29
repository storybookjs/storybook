import type { FC } from 'react';
import React, { Fragment, useRef, useEffect, useState } from 'react';

import { Button } from 'storybook/internal/components';

import type { Combo } from 'storybook/manager-api';
import { Consumer } from 'storybook/manager-api';
import { type CSSObject, Global, styled } from 'storybook/theming/emotion';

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

  const project = refs[refId]?.project;
  const local = project?.kind === 'local' && !project.started;
  // Unmount the old iframe before starting again, even when the child reuses its port.
  if (local) delete frames[active];
  const [attempt, retry] = useState(0);
  const [failed, setFailed] = useState<string>();
  useEffect(() => {
    if (!local) return;
    let cancelled = false;
    setFailed(undefined);
    fetch(project.startUrl, { method: 'POST', headers: { 'X-Storybook-Project': refId } })
      .then(async (response) => {
        if (!response.ok) {
          if (!cancelled) setFailed(refId);
          return;
        }
        const { url } = await response.json();
        if (!cancelled) await api.updateRef(refId, { url, project: { ...project, started: true } });
      })
      .catch(() => {
        if (!cancelled) setFailed(refId);
      });
    return () => {
      cancelled = true;
    };
  }, [local, project, refId, api, attempt]);

  const refsToLoad = Object.values(refs).filter((ref) => {
    return ref.type === 'auto-inject' || (ref.id === refId && !local);
  }, {});

  if (!globalThis.STORYBOOK_WORKSPACE_ONLY && !frames['storybook-preview-iframe']) {
    // The local preview iframe must always use the host's own URL, so pass `refId: undefined`
    // explicitly. Passing the current story's `refId` makes getStoryHrefs return the composed
    // ref's iframe URL, and since this is only set once, the local frame would stay stuck on
    // the ref's Storybook when a ref story is loaded first (#34553).
    // Only workspace links need a fallback while the project index is loading.
    // Ordinary Composition must not start the host's first story in the background.
    frames['storybook-preview-iframe'] = api.getStoryHrefs(
      globalThis.STORYBOOK_PROJECTS_URL && refId ? '*' : storyId,
      {
        queryParams: { ...queryParams, ...(version && { version }) },
        refId: undefined,
        viewMode,
      }
    ).previewHref;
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
      {local &&
        (failed === refId ? (
          <div role="alert">
            Could not start the preview for {refId}. Check the Storybook terminal.
            <Button ariaLabel={false} onClick={() => retry((value) => value + 1)}>
              Try again
            </Button>
          </div>
        ) : (
          <div role="status">Starting {refId}…</div>
        ))}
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
      {Object.entries(frames).map(([id, src]) => (
        <Viewport key={id} id={id} src={src} active={id === active} scale={scale} />
      ))}
    </Fragment>
  );
};

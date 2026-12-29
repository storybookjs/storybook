import type { FC } from 'react';
import React, { Fragment, useEffect, useRef, useState } from 'react';

import { EmptyTabContent, Loader } from 'storybook/internal/components';
import { PREVIEW_BUILDER_PROGRESS, SET_CURRENT_STORY } from 'storybook/internal/core-events';
import type { Addon_WrapperType } from 'storybook/internal/types';

import { Helmet } from 'react-helmet-async';
import { Consumer, addons, type Combo } from 'storybook/manager-api';

import { focusableUIElements } from '../../../manager-api/modules/layout.ts';
import { useLandmark } from '../../hooks/useLandmark.ts';
import { isReviewCollectionStoryRoute } from '../../../shared/review/routes.ts';
import { ReviewToolbarHeader } from '../review/components/ReviewToolbarHeader.tsx';
import { FramesRenderer } from './FramesRenderer.tsx';
import { ToolbarComp } from './Toolbar.tsx';
import { ApplyWrappers } from './Wrappers.tsx';
import { FederationProvider, federationTool, useFederationStatus } from './tools/federation.tsx';
import { ZoomConsumer, ZoomProvider } from './tools/zoom.tsx';
import * as S from './utils/components.ts';
import type { PreviewProps } from './utils/types.tsx';

const canvasMapper = ({ state, api }: Combo) => ({
  api,
  storyId: state.storyId,
  refId: state.refId,
  viewMode: state.viewMode,
  customCanvas: api.renderPreview,
  queryParams: state.customQueryParams,
  getElements: api.getElements,
  entry: api.getData(state.storyId, state.refId),
  previewInitialized: state.previewInitialized,
  refs: state.refs,
});

const Preview = React.memo<PreviewProps>(function Preview(props) {
  const {
    api,
    id: previewId,
    options,
    viewMode,
    storyId,
    entry = undefined,
    description,
    baseUrl,
    withLoader = true,
    tools,
    toolsExtra,
    wrappers,
    path,
    queryParams,
  } = props;

  const shouldScale = viewMode === 'story';
  const { showToolbar } = options;
  const customisedShowToolbar = api.getShowToolbarWithCustomisations(showToolbar);
  const isReviewCollectionStory = isReviewCollectionStoryRoute(path, queryParams);

  const previousStoryId = useRef(storyId);

  useEffect(() => {
    if (entry && viewMode) {
      // Don't emit the event on first ("real") render, only when entry changes
      if (storyId === previousStoryId.current) {
        return;
      }

      previousStoryId.current = storyId;

      if (viewMode.match(/docs|story/)) {
        const { refId, id } = entry;
        api.emit(SET_CURRENT_STORY, {
          storyId: id,
          viewMode,
          options: { target: refId },
        });
      }
    }
  }, [entry, viewMode, storyId, api]);

  const mainRef = useRef<HTMLElement>(null);
  const { landmarkProps } = useLandmark(
    { 'aria-labelledby': 'main-preview-heading', role: 'main' },
    mainRef
  );

  const workspace = globalThis.STORYBOOK_PROJECTS_URL;
  const showFederation = customisedShowToolbar && toolsExtra.includes(federationTool);
  const Workspace = workspace ? FederationProvider : Fragment;
  return (
    <Fragment>
      {previewId === 'main' && (
        <Helmet key="description">
          <title>{description}</title>
        </Helmet>
      )}
      <ZoomProvider shouldScale={shouldScale}>
        <Workspace {...(workspace ? { enabled: !!showFederation } : {})}>
          <S.PreviewContainer>
            {customisedShowToolbar && isReviewCollectionStory ? <ReviewToolbarHeader /> : null}
            <ToolbarComp
              key="tools"
              isShown={customisedShowToolbar}
              tools={tools}
              toolsExtra={toolsExtra}
            />
            <S.FrameWrap ref={mainRef} id={focusableUIElements.previewRegion} {...landmarkProps}>
              <h2 id="main-preview-heading" className="sb-sr-only">
                Main preview area
              </h2>
              <S.CanvasWrap>
                <Canvas {...{ withLoader, baseUrl }} wrappers={wrappers} />
              </S.CanvasWrap>
            </S.FrameWrap>
          </S.PreviewContainer>
        </Workspace>
      </ZoomProvider>
    </Fragment>
  );
});

export { Preview };

const Canvas: FC<{
  withLoader: boolean;
  baseUrl: string;
  children?: never;
  wrappers: Addon_WrapperType[];
}> = ({ baseUrl, withLoader, wrappers }) => {
  const federation = useFederationStatus();
  return (
    <Consumer filter={canvasMapper}>
      {({
        api,
        entry,
        refs,
        customCanvas,
        storyId,
        refId,
        viewMode,
        queryParams,
        previewInitialized,
      }) => {
        const id = 'canvas';

        const [progress, setProgress] = useState(undefined);
        useEffect(() => {
          if (globalThis.CONFIG_TYPE === 'DEVELOPMENT') {
            try {
              const channel = addons.getChannel();

              channel.on(PREVIEW_BUILDER_PROGRESS, (options) => {
                setProgress(options);
              });
            } catch {
              //
            }
          }
        }, []);
        if (globalThis.STORYBOOK_WORKSPACE_ONLY && !refId) {
          return Object.keys(refs).length ? (
            <EmptyTabContent
              title="Choose a story"
              description="Select a story in the sidebar to open its project preview."
            />
          ) : (
            <EmptyTabContent
              title="No projects found"
              description="Check the project paths in your Storybook configuration."
            />
          );
        }
        // FramesRenderer shows startup progress and a retry action until a local child has a URL.
        const ref = refId ? refs[refId] : undefined;
        const refLoading =
          ref && !ref.previewInitialized && (ref.project?.kind !== 'local' || ref.project.started);
        // The root also might need to wait on webpack
        // @ts-expect-error (non strict)
        const isBuilding = !(progress?.value === 1 || progress === undefined);
        const rootLoading = !refId && (!previewInitialized || isBuilding);
        const isLoading = entry ? refLoading || rootLoading : rootLoading;

        return (
          <ZoomConsumer>
            {({ value: scale }) => {
              return (
                <>
                  {withLoader && isLoading && !federation?.blocked && (
                    <S.LoaderWrapper>
                      <Loader id="preview-loader" role="progressbar" progress={progress} />
                    </S.LoaderWrapper>
                  )}
                  <ApplyWrappers id={id} storyId={storyId} viewMode={viewMode} wrappers={wrappers}>
                    {customCanvas ? (
                      customCanvas(storyId, viewMode, id, baseUrl, scale, queryParams)
                    ) : (
                      <FramesRenderer
                        api={api}
                        refs={refs}
                        scale={scale}
                        entry={entry}
                        viewMode={viewMode}
                        // @ts-expect-error (non strict)
                        refId={refId}
                        queryParams={queryParams}
                        storyId={storyId}
                      />
                    )}
                  </ApplyWrappers>
                </>
              );
            }}
          </ZoomConsumer>
        );
      }}
    </Consumer>
  );
};

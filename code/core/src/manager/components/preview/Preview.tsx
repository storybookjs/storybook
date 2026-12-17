import type { FC } from 'react';
import React, { Fragment, useEffect, useRef, useState } from 'react';

import { Loader } from 'storybook/internal/components';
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
import { ZoomConsumer, ZoomProvider } from './tools/zoom.tsx';
import { reseatCanvas } from './utils/canvasSeat.ts';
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
    refId,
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

  const previousSelection = useRef({ storyId, refId });

  useEffect(() => {
    if (entry && viewMode) {
      // Don't emit the event on first ("real") render, only when entry changes
      const previous = previousSelection.current;
      if (storyId === previous.storyId && refId === previous.refId) {
        return;
      }

      previousSelection.current = { storyId, refId };

      if (viewMode.match(/docs|story/)) {
        const selection = { storyId: entry.id, viewMode, options: { target: entry.refId } };
        // A frame that already shows the story became the main preview: it is not told again.
        if (reseatCanvas({ storyId: entry.id, viewMode, refId: entry.refId })) {
          api
            .getChannel()
            ?.receive?.({ type: SET_CURRENT_STORY, args: [selection], from: 'manager' });
        } else {
          api.emit(SET_CURRENT_STORY, selection);
        }
      }
    }
  }, [entry, viewMode, storyId, refId, api]);

  const mainRef = useRef<HTMLElement>(null);
  const { landmarkProps } = useLandmark(
    { 'aria-labelledby': 'main-preview-heading', role: 'main' },
    mainRef
  );

  return (
    <Fragment>
      {previewId === 'main' && (
        <Helmet key="description">
          <title>{description}</title>
        </Helmet>
      )}
      <ZoomProvider shouldScale={shouldScale}>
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
        // A ref simply depends on its readiness
        // @ts-expect-error (non strict)
        const refLoading = !!refs[refId] && !refs[refId].previewInitialized;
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
                  {withLoader && isLoading && (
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

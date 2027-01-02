/* oxlint-disable react-classic/destructuring-assignment */
import type { FunctionComponent } from 'react';
import React, { useContext, useEffect, useId, useRef, useState } from 'react';

import { ErrorFormatter, Loader } from 'storybook/internal/components';
import { observeIframeResize } from 'storybook/internal/iframe-resize';
import type { DocsContextProps, PreparedStory } from 'storybook/internal/types';

import { styled } from 'storybook/theming/emotion';

import { getStoryHref } from '../getStoryHref.ts';
import { IFrame } from './IFrame.tsx';
import { ZoomContext } from './ZoomContext.ts';

interface CommonProps {
  story: PreparedStory;
  inline: boolean;
  primary: boolean;
}

interface InlineStoryProps extends CommonProps {
  inline: true;
  height?: string;
  autoplay: boolean;
  forceInitialArgs: boolean;
  renderStoryToElement: DocsContextProps['renderStoryToElement'];
}

interface IFrameStoryProps extends CommonProps {
  inline: false;
  height: string;
  autoResize?: boolean;
}

export type StoryProps = InlineStoryProps | IFrameStoryProps;

export const storyBlockIdFromId = ({ story, primary }: StoryProps) =>
  `story--${story.id}${primary ? '--primary' : ''}`;

const InlineStory: FunctionComponent<InlineStoryProps> = (props) => {
  const storyRef = useRef();
  const [showLoader, setShowLoader] = useState(true);
  const [error, setError] = useState<Error>();

  const { story, height, autoplay, forceInitialArgs, renderStoryToElement } = props;

  useEffect(() => {
    if (!(story && storyRef.current)) {
      return () => {};
    }
    const element = storyRef.current as HTMLElement;
    const cleanup = renderStoryToElement(
      story,
      element,
      {
        showMain: () => setError(undefined),
        showError: ({ title, description }: { title: string; description: string }) =>
          setError(new Error(`${title} - ${description}`)),
        showException: (err: Error) => setError(err),
      },
      { autoplay, forceInitialArgs }
    );
    setShowLoader(false);
    return () => {
      // It seems like you are supposed to unmount components outside of `useEffect`:
      //   https://github.com/facebook/react/issues/25675#issuecomment-1363957941
      Promise.resolve().then(() => cleanup());
    };
  }, [autoplay, renderStoryToElement, story]);

  return (
    <>
      {error ? (
        <pre>
          <ErrorFormatter error={error} />
        </pre>
      ) : (
        <>
          {height ? (
            <style>{`#${storyBlockIdFromId(
              props
            )} { min-height: ${height}; transform: translateZ(0); overflow: auto }`}</style>
          ) : null}
          {showLoader && <StorySkeleton />}
        </>
      )}
      {/* Stays mounted and laid out while the error shows, so a recovering story renders here at its real size */}
      <div
        ref={storyRef as any}
        id={`${storyBlockIdFromId(props)}-inner`}
        data-name={story.name}
        lang={story.parameters?.htmlLang || 'en'}
        style={error ? { visibility: 'hidden' } : undefined}
      />
    </>
  );
};

const IFrameStory: FunctionComponent<IFrameStoryProps> = ({
  story,
  height = '500px',
  autoResize = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const iframeId = useId();
  const [measuredHeight, setMeasuredHeight] = useState<string | null>(null);
  const { scale } = useContext(ZoomContext);

  useEffect(() => {
    if (!autoResize) {
      return undefined;
    }

    const iframe = containerRef.current?.querySelector('iframe');
    if (!iframe) {
      return undefined;
    }

    return observeIframeResize({
      iframe,
      targetWindow: window,
      requestTargetOrigin: window.location.origin,
      requireSameOrigin: true,
      scheduleRequest: (callback) => {
        const frame = requestAnimationFrame(callback);
        return () => cancelAnimationFrame(frame);
      },
      onResize: ({ height: nextHeight }) => {
        setMeasuredHeight(`${Math.ceil(nextHeight)}px`);
      },
    });
  }, [autoResize, height, scale, story.id]);

  const iframeHeight = autoResize ? measuredHeight ?? height : height;

  return (
    <div
      ref={containerRef}
      data-testid="docs-story-iframe-container"
      style={{ width: '100%', height: iframeHeight }}
    >
      <IFrame
        key={`${story.id}-${autoResize ? 'auto-resize' : 'fixed-height'}`}
        id={`iframe--${story.id}-${iframeId}`}
        title={story.name}
        src={getStoryHref(story.id, {
          viewMode: 'story',
          ...(autoResize ? { docsResize: 'true' } : {}),
        })}
        allowFullScreen
        scale={scale}
        style={{
          width: '100%',
          height: '100%',
          border: '0 none',
        }}
      />
    </div>
  );
};

/** A story element, either rendered inline or in an iframe, with configurable height. */

const ErrorMessage = styled.strong(({ theme }) => ({
  color: theme.color.orange,
}));

const Story: FunctionComponent<StoryProps> = (props) => {
  const { inline, story } = props;

  if (inline && !props.autoplay && story.usesMount) {
    return (
      <ErrorMessage>
        This story mounts inside of play. Set{' '}
        <a href="https://storybook.js.org/docs/api/doc-blocks/doc-block-story?ref=ui#autoplay">
          autoplay
        </a>{' '}
        to true to view this story.
      </ErrorMessage>
    );
  }

  return (
    <div id={storyBlockIdFromId(props)} className="sb-story sb-unstyled" data-story-block="true">
      {inline ? (
        // Another story needs its own element, because the last one may still be cleaning up.
        <InlineStory key={story.id} {...(props as InlineStoryProps)} />
      ) : (
        <IFrameStory
          key={`${story.id}-${(props as IFrameStoryProps).height}-${(props as IFrameStoryProps).autoResize}`}
          {...(props as IFrameStoryProps)}
        />
      )}
    </div>
  );
};

const StorySkeleton = () => <Loader />;

export { Story, StorySkeleton };

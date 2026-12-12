import React, { useCallback, useContext, useMemo } from 'react';
import type { ComponentProps, FC } from 'react';

import { FORCE_REMOUNT } from 'storybook/internal/core-events';
import { InvalidBlockOfPropError } from 'storybook/internal/preview-errors';
import type { ModuleExport, ModuleExports, PreparedStory } from 'storybook/internal/types';

import type { Layout, PreviewProps as PurePreviewProps } from '../components';
import { Preview as PurePreview } from '../components';
import type { DocsContextProps } from './DocsContext.ts';
import { DocsContext } from './DocsContext';
import type { SourceProps } from './Source';
import { useServiceSourceProps, useSourceProps } from './Source';
import type { SourceContextProps } from './SourceContainer.tsx';
import { SourceContext } from './SourceContainer';
import type { StoryProps } from './Story';
import { Story } from './Story';
import { useOf } from './useOf';
import { withMdxComponentOverride } from './with-mdx-component-override';

type CanvasProps = Pick<PurePreviewProps, 'withToolbar' | 'additionalActions' | 'className'> & {
  /**
   * Pass the export defining a story to render that story
   *
   * ```jsx
   * import { Meta, Canvas } from '@storybook/addon-docs/blocks';
   * import * as ButtonStories from './Button.stories';
   *
   * <Meta of={ButtonStories} />
   * <Canvas of={ButtonStories.Primary} />
   * ```
   */
  of?: ModuleExport;
  /**
   * Pass all exports of the CSF file if this MDX file is unattached
   *
   * ```jsx
   * import { Canvas } from '@storybook/addon-docs/blocks';
   * import * as ButtonStories from './Button.stories';
   *
   * <Canvas of={ButtonStories.Primary} meta={ButtonStories} />;
   * ```
   */
  meta?: ModuleExports;
  /**
   * Specify the initial state of the source panel hidden: the source panel is hidden by default
   * shown: the source panel is shown by default none: the source panel is not available and the
   * button to show it is hidden
   *
   * @default 'hidden'
   */
  sourceState?: 'hidden' | 'shown' | 'none';
  /**
   * How to layout the story within the canvas padded: the story has padding within the canvas
   * fullscreen: the story is rendered edge to edge within the canvas centered: the story is
   * centered within the canvas
   *
   * @default 'padded'
   */
  layout?: Layout;
  /** @see {SourceProps} */
  source?: Omit<SourceProps, 'dark'>;
  /** @see {StoryProps} */
  story?: Pick<StoryProps, 'inline' | 'height' | 'autoplay' | '__forceInitialArgs' | '__primary'>;
};

const CanvasPreview: FC<
  CanvasProps & {
    docsContext: DocsContextProps;
    resolvedStory: PreparedStory;
    sourceProps: ComponentProps<typeof PurePreview>['withSource'];
  }
> = ({ resolvedStory, docsContext, sourceProps, ...props }) => {
  const layout =
    props.layout ??
    resolvedStory.parameters.layout ??
    resolvedStory.parameters.docs?.canvas?.layout ??
    'padded';
  const withToolbar =
    props.withToolbar ?? resolvedStory.parameters.docs?.canvas?.withToolbar ?? false;
  const additionalActions =
    props.additionalActions ?? resolvedStory.parameters.docs?.canvas?.additionalActions;
  const sourceState =
    props.sourceState ?? resolvedStory.parameters.docs?.canvas?.sourceState ?? 'hidden';
  const className = props.className ?? resolvedStory.parameters.docs?.canvas?.className;
  // By default, stories will be iframed, but most frameworks support inline rendering and override that in a docs entry file
  const inline = props.story?.inline ?? resolvedStory.parameters?.docs?.story?.inline ?? false;

  const handleReloadStory = useCallback(() => {
    docsContext.channel.emit(FORCE_REMOUNT, { storyId: resolvedStory.id });
  }, [docsContext.channel, resolvedStory.id]);

  return (
    <PurePreview
      withSource={sourceState === 'none' ? undefined : sourceProps}
      isExpanded={sourceState === 'shown'}
      withToolbar={withToolbar}
      additionalActions={additionalActions}
      className={className}
      layout={layout}
      inline={inline}
      onReloadStory={inline ? handleReloadStory : undefined}
    >
      <Story of={props.of || resolvedStory.moduleExport} meta={props.meta} {...props.story} />
    </PurePreview>
  );
};

const CanvasWithStoryDocsSnippet: FC<
  CanvasProps & {
    docsContext: DocsContextProps;
    sourceContext: SourceContextProps;
    resolvedStory: PreparedStory;
  }
> = ({ resolvedStory, docsContext, sourceContext, ...props }) => {
  const sourceStory = useMemo(() => {
    if (props.of) {
      return resolvedStory;
    }
    if (props.source?.of) {
      return docsContext.resolveOf(props.source.of, ['story']).story;
    }
    return resolvedStory;
  }, [docsContext, props.of, props.source?.of, resolvedStory]);
  const sourceProps = useServiceSourceProps(
    { ...props.source, ...(props.of && { of: props.of }) },
    docsContext,
    sourceContext,
    sourceStory
  );
  return (
    <CanvasPreview
      {...props}
      docsContext={docsContext}
      resolvedStory={resolvedStory}
      sourceProps={sourceProps}
    />
  );
};

const CanvasImpl: FC<CanvasProps> = (props) => {
  const docsContext = useContext(DocsContext);
  const sourceContext = useContext(SourceContext);
  const { of, source } = props;
  if ('of' in props && of === undefined) {
    throw new InvalidBlockOfPropError();
  }

  const { story } = useOf(of || 'story', ['story']);

  if (globalThis.FEATURES?.docgenServer) {
    return (
      <CanvasWithStoryDocsSnippet
        {...props}
        docsContext={docsContext}
        sourceContext={sourceContext}
        resolvedStory={story}
      />
    );
  }

  const sourceProps = useSourceProps({ ...source, ...(of && { of }) }, docsContext, sourceContext);

  return (
    <CanvasPreview
      {...props}
      docsContext={docsContext}
      resolvedStory={story}
      sourceProps={sourceProps}
    />
  );
};

export const Canvas = withMdxComponentOverride('Canvas', CanvasImpl);

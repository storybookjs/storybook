/* oxlint-disable react-classic/destructuring-assignment */
import React, { useCallback, useContext } from 'react';
import type { FC } from 'react';

import { pagePreview, useCodeCaret, useStoryCode } from 'storybook/internal/components';
import { FORCE_REMOUNT } from 'storybook/internal/core-events';
import { InvalidBlockOfPropError } from 'storybook/internal/preview-errors';
import type { ModuleExport, ModuleExports } from 'storybook/internal/types';

import { getService } from 'storybook/preview-api';

import type { Layout, PreviewProps as PurePreviewProps } from '../components';
import { Preview as PurePreview } from '../components';
import { DocsContext } from './DocsContext';
import type { SourceProps } from './Source';
import { useSourceProps } from './Source';
import { SourceContext } from './SourceContainer';
import type { StoryProps } from './Story';
import { Story } from './Story';
import { useOf } from './useOf';
import { useServiceStorySource } from './use-service-story-docs.ts';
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
   * Whether the story's code stands under it. `none` leaves it out; `hidden` and `shown` both show
   * it, as the code is always open.
   *
   * @default 'shown'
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

const CanvasImpl: FC<CanvasProps> = (props) => {
  const docsContext = useContext(DocsContext);
  const sourceContext = useContext(SourceContext);
  const { of, source } = props;
  if ('of' in props && of === undefined) {
    throw new InvalidBlockOfPropError();
  }

  const { story } = useOf(of || 'story', ['story']);
  // Asked of the service on the docgen server, so the code does not wait for the story to render.
  const service = useServiceStorySource(story, docsContext, source?.__forceInitialArgs);
  const sourceProps = useSourceProps(
    { ...source, ...(of && { of }) },
    docsContext,
    sourceContext,
    service.markup,
    service.warning,
    service.loading
  );
  // Code that is how the story is drawn can be typed in, where the preview says so.
  const asked = service.live && sourceProps.code === service.markup;
  const { said, edited, components, update, reset } = useStoryCode(
    story.id,
    pagePreview,
    docsContext.channel,
    asked,
    asked ? getService('core/story-components', { internal: true }) : undefined
  );

  const sourceState = props.sourceState ?? story.parameters.docs?.canvas?.sourceState;
  const editable = said && !said.readOnly && sourceState !== 'none';
  const onCaret = useCodeCaret(story.id, editable ? service.markup : undefined, service.narrow);

  const layout =
    props.layout ?? story.parameters.layout ?? story.parameters.docs?.canvas?.layout ?? 'padded';
  const withToolbar = props.withToolbar ?? story.parameters.docs?.canvas?.withToolbar ?? false;
  const additionalActions =
    props.additionalActions ?? story.parameters.docs?.canvas?.additionalActions;
  const className = props.className ?? story.parameters.docs?.canvas?.className;
  // By default, stories will be iframed, but most frameworks support inline rendering and override that in a docs entry file
  const inline = props.story?.inline ?? story.parameters?.docs?.story?.inline ?? false;

  const handleReloadStory = useCallback(() => {
    docsContext.channel.emit(FORCE_REMOUNT, { storyId: story.id });
  }, [docsContext.channel, story.id]);

  return (
    <PurePreview
      withSource={sourceState === 'none' ? undefined : sourceProps}
      codeEditing={{
        code: said?.code,
        narrow:
          said?.code === undefined && sourceProps.code === service.markup
            ? service.narrow
            : undefined,
        ariaLabel: `Code of ${story.name}`,
        // Code typed back to how the story is drawn is no edit.
        onChange: editable
          ? (typed) =>
              typed === service.markup || typed === service.narrow ? reset() : update(typed)
          : undefined,
        onCaret,
        components,
        onReset: edited ? reset : undefined,
        error: said?.error?.message,
        // The primary story's code has the controls right under it.
        collapsible: Boolean(props.story?.__primary),
      }}
      withToolbar={withToolbar}
      additionalActions={additionalActions}
      className={className}
      layout={layout}
      inline={inline}
      onReloadStory={inline ? handleReloadStory : undefined}
    >
      <Story of={of || story.moduleExport} meta={props.meta} {...props.story} />
    </PurePreview>
  );
};

export const Canvas = withMdxComponentOverride('Canvas', CanvasImpl);

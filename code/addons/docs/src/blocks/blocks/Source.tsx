import type { ComponentProps, FC } from 'react';
import React, { useContext, useMemo } from 'react';

import {
  SourceType,
  getSourceSnippetRuntime,
  sourceInsteadWarning,
} from 'storybook/internal/docs-tools';
import { InvalidBlockOfPropError } from 'storybook/internal/preview-errors';
import type { Args, ModuleExport, PreparedStory, StoryId } from 'storybook/internal/types';

import type { SourceCodeProps } from '../components/Source';
import { Source as PureSource, SourceError } from '../components/Source';
import type { DocsContextProps } from './DocsContext';
import { DocsContext } from './DocsContext';
import type { SourceContextProps, SourceItem } from './SourceContainer';
import { SourceContext, UNKNOWN_ARGS_HASH, argsHash } from './SourceContainer';
import { useServiceStorySource } from './use-service-story-docs.ts';
import { useTransformCode } from './useTransformCode.tsx';
import { withMdxComponentOverride } from './with-mdx-component-override';

export type SourceParameters = SourceCodeProps & {
  /** Where to read the source code from, see `SourceType` */
  type?: SourceType;
  /** Transform the detected source for display */
  transform?: (
    code: string,
    storyContext: ReturnType<DocsContextProps['getStoryContext']>
  ) => string | Promise<string>;
  /** Internal: set by our CSF loader (`enrichCsf` in `storybook/internal/csf-tools`). */
  originalSource?: string;
};

export type SourceProps = SourceParameters & {
  /**
   * Pass the export defining a story to render its source
   *
   * ```jsx
   * import { Source } from '@storybook/addon-docs/blocks';
   * import * as ButtonStories from './Button.stories';
   *
   * <Source of={ButtonStories.Primary} />;
   * ```
   */
  of?: ModuleExport;

  /** Internal prop to control if a story re-renders on args updates */
  __forceInitialArgs?: boolean;
};

const EMPTY_SOURCE_CONTEXT: SourceContextProps = { sources: {} };

const getStorySource = (
  storyId: StoryId,
  args: Args,
  sourceContext: SourceContextProps
): SourceItem => {
  const { sources } = sourceContext;

  const sourceMap = sources?.[storyId];
  // If the source decorator hasn't provided args, we fallback to the "unknown args"
  // version of the source (which means if you render a story >1 time with different args
  // you'll get the same source value both times).
  const source = sourceMap?.[argsHash(args)] || sourceMap?.[UNKNOWN_ARGS_HASH];

  // source rendering is async so source is unavailable at the start of the render cycle,
  // so we fail gracefully here without warning
  return source || { code: '' };
};

const useCode = ({
  snippet,
  serviceSnippet,
  serviceLoading,
  storyContext,
  typeFromProps,
  transformFromProps,
}: {
  snippet: SourceItem | null;
  serviceSnippet: string;
  serviceLoading: boolean;
  storyContext: ReturnType<DocsContextProps['getStoryContext']>;
  typeFromProps: SourceType;
  transformFromProps?: SourceProps['transform'];
  // `kind` says where the code is from: the story's parameters, the story-docs service, an emit of
  // the preview, or the story's source as written. `awaited` says the code is still to come: from
  // the service, or from an async `transform`.
}): SourceItem & { kind: 'authored' | 'service' | 'emitted' | 'original'; awaited?: boolean } => {
  const parameters = storyContext.parameters ?? {};
  const sourceParameters = (parameters.docs?.source || {}) as SourceParameters;

  const type = typeFromProps || sourceParameters.type || SourceType.AUTO;

  const staticSnippet = serviceSnippet || snippet?.code;
  // The service says how the story is drawn a moment after the page stands. The story's source as
  // written does not stand in for it meanwhile: the code would change under the reader.
  const awaitsService = type !== SourceType.CODE && !staticSnippet && serviceLoading;
  const useSnippet =
    // if something says how the story is drawn
    (type !== SourceType.CODE && (staticSnippet || awaitsService)) ||
    // a story that asks for its snippet waits for the preview to print it, where the preview
    // prints snippets; where the server reads them, the story as written stands in for none
    (type === SourceType.DYNAMIC && getSourceSnippetRuntime() === 'preview');

  const sourceKind: 'service' | 'emitted' | 'original' = useSnippet
    ? serviceSnippet
      ? 'service'
      : 'emitted'
    : 'original';

  const code =
    sourceKind === 'service'
      ? serviceSnippet
      : sourceKind === 'emitted'
        ? snippet?.code || ''
        : sourceParameters.originalSource || '';

  // The emitted snippet is already transformed by emitTransformCode,
  // so only transformFromProps applies to it.
  // Code that is still to come is not transformed: the answer would stand in for the code's.
  const activeTransformer = awaitsService
    ? undefined
    : (transformFromProps ?? (sourceKind === 'emitted' ? undefined : sourceParameters.transform));

  const transformed = useTransformCode(
    { code, language: sourceKind === 'emitted' ? snippet?.language : undefined },
    activeTransformer,
    storyContext
  );

  if (sourceParameters.code !== undefined) {
    return { code: sourceParameters.code, kind: 'authored' };
  }

  const { pending, ...transformedSource } = transformed;
  return { ...transformedSource, kind: sourceKind, awaited: awaitsService || pending };
};

// state is used by the Canvas block, which also calls useSourceProps
type PureSourceProps = ComponentProps<typeof PureSource>;

export const useSourceProps = (
  props: SourceProps,
  docsContext: DocsContextProps,
  sourceContext: SourceContextProps,
  serviceSnippet = '',
  serviceWarning?: string,
  // Whether the story-docs service is still to answer.
  serviceLoading = false
): PureSourceProps => {
  const { of } = props;

  const story = useMemo(() => {
    if (of) {
      const resolved = docsContext.resolveOf(of, ['story']);
      return resolved.story;
    } else {
      try {
        // Always fall back to the primary story for source parameters, even if code is set.
        return docsContext.storyById();
      } catch {
        // You are allowed to use <Source code="..." /> and <Canvas /> unattached.
      }
    }
  }, [docsContext, of]);

  const storyContext = story ? docsContext.getStoryContext(story) : {};

  const argsForSource = props.__forceInitialArgs
    ? storyContext.initialArgs
    : storyContext.unmappedArgs;

  const source = story ? getStorySource(story.id, argsForSource, sourceContext) : null;

  const {
    code: transformedCode,
    language: snippetLanguage,
    kind,
    awaited,
  } = useCode({
    snippet: source,
    serviceSnippet,
    serviceLoading,
    storyContext: { ...storyContext, args: argsForSource },
    typeFromProps: props.type as SourceType,
    transformFromProps: props.transform,
  });

  if ('of' in props && of === undefined) {
    throw new InvalidBlockOfPropError();
  }

  const sourceParameters = (story?.parameters?.docs?.source || {}) as SourceParameters;
  let format = props.format;

  // The story's source as written is JavaScript or TypeScript, whatever its markup is written in.
  const language = props.language ?? (kind === 'original' ? 'jsx' : sourceParameters.language);
  const dark = props.dark ?? sourceParameters.dark ?? false;

  if (props.code === undefined && !story) {
    return { error: SourceError.SOURCE_UNAVAILABLE };
  }

  if (props.code !== undefined) {
    return {
      code: props.code,
      format,
      language: language ?? 'jsx',
      dark,
    };
  }

  // A provider prints its markup as it reads by itself. Other code keeps the indent it was written
  // at, which the format takes off.
  format = kind === 'service' ? false : (source?.format ?? true);

  // The warning of the code that is shown, also once a `transform` rewrote it.
  const warning = {
    authored: undefined,
    service: serviceWarning,
    emitted: source?.warning,
    original: sourceInsteadWarning(serviceWarning),
  }[kind];

  return {
    code: transformedCode,
    format,
    language: language ?? snippetLanguage ?? 'jsx',
    dark,
    warning,
    ...(awaited && { isLoading: true }),
  };
};

const SourceWithStoryDocsSnippet: FC<
  SourceProps & {
    docsContext: DocsContextProps;
    sourceContext: SourceContextProps;
    story: PreparedStory;
  }
> = ({ story, docsContext, sourceContext, ...props }) => {
  const { markup, narrow, warning, loading } = useServiceStorySource(
    story,
    docsContext,
    props.__forceInitialArgs
  );
  const sourceProps = useSourceProps(props, docsContext, sourceContext, markup, warning, loading);
  return <PureSource {...sourceProps} {...(sourceProps.code === markup && { narrow })} />;
};

/**
 * Story source doc block renders source code if provided, or the source for a story if `storyId` is
 * provided, or the source for the current story if nothing is provided.
 */
const SourceWithStorySnippet = (props: SourceProps) => {
  const { of } = props;
  const sourceContext = useContext(SourceContext);
  const docsContext = useContext(DocsContext);

  const story = useMemo(() => {
    if (of) {
      const resolved = docsContext.resolveOf(of, ['story']);
      return resolved.story;
    }
    try {
      return docsContext.storyById();
    } catch {
      // You are allowed to use <Source code="..." /> and <Canvas /> unattached.
    }
  }, [docsContext, of]);

  if (globalThis.FEATURES?.docgenServer && story?.id) {
    return (
      <SourceWithStoryDocsSnippet
        {...props}
        docsContext={docsContext}
        sourceContext={sourceContext}
        story={story}
      />
    );
  }

  const sourceProps = useSourceProps(props, docsContext, sourceContext);
  return <PureSource {...sourceProps} />;
};

const SourceWithCode = (props: SourceProps) => {
  const docsContext = useContext(DocsContext);
  const sourceProps = useSourceProps(props, docsContext, EMPTY_SOURCE_CONTEXT);

  return <PureSource {...sourceProps} />;
};

const SourceImpl = (props: SourceProps) => {
  const hasCodeProp = props.code !== undefined;
  return hasCodeProp ? <SourceWithCode {...props} /> : <SourceWithStorySnippet {...props} />;
};

export const Source = withMdxComponentOverride('Source', SourceImpl);

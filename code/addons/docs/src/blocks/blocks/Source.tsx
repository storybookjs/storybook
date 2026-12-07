import type { ComponentProps, FC } from 'react';
import React, { useContext, useMemo } from 'react';

import { SourceType } from 'storybook/internal/docs-tools';
import { InvalidBlockOfPropError } from 'storybook/internal/preview-errors';
import type { Args, ModuleExport, PreparedStory, StoryId } from 'storybook/internal/types';

import type { SourceCodeProps } from '../components/Source';
import { Source as PureSource, SourceError } from '../components/Source';
import type { DocsContextProps } from './DocsContext';
import { DocsContext } from './DocsContext';
import type { SourceContextProps, SourceItem } from './SourceContainer';
import { SourceContext, UNKNOWN_ARGS_HASH, argsHash } from './SourceContainer';
import { useArgs, useArgsIfDefined } from './useArgs.ts';
import { useServiceStoryLiveSnippet } from './use-service-story-docs.ts';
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
): { source: SourceItem; hasCurrentSource: boolean } => {
  const { sources } = sourceContext;

  const sourceMap = sources?.[storyId];
  const argsSource = sourceMap?.[argsHash(args)];
  const unknownArgsSource = sourceMap?.[UNKNOWN_ARGS_HASH];
  // If the source decorator hasn't provided args, we fallback to the "unknown args"
  // version of the source (which means if you render a story >1 time with different args
  // you'll get the same source value both times).
  const source = argsSource || unknownArgsSource || sourceContext.latestSources?.[storyId];

  // source rendering is async so source is unavailable at the start of the render cycle,
  // so we fail gracefully here without warning
  return { source: source || { code: '' }, hasCurrentSource: !!(argsSource || unknownArgsSource) };
};

const useCode = ({
  snippet,
  serviceSnippet,
  storyContext,
  typeFromProps,
  transformFromProps,
  hasCurrentSource,
}: {
  snippet: SourceItem | null;
  serviceSnippet: string;
  storyContext: ReturnType<DocsContextProps['getStoryContext']>;
  typeFromProps: SourceType;
  transformFromProps?: SourceProps['transform'];
  hasCurrentSource: boolean;
}): SourceItem => {
  const parameters = storyContext.parameters ?? {};
  const { __isArgsStory: isArgsStory } = parameters;
  const sourceParameters = (parameters.docs?.source || {}) as SourceParameters;

  const type = typeFromProps || sourceParameters.type || SourceType.AUTO;

  const staticSnippet = serviceSnippet || snippet?.code;
  const useSnippet =
    // if user has explicitly set this as dynamic, use snippet
    type === SourceType.DYNAMIC ||
    // if this is an args story and there's a snippet
    (type === SourceType.AUTO &&
      staticSnippet &&
      isArgsStory &&
      (serviceSnippet || hasCurrentSource || !sourceParameters.transform));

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
  const activeTransformer =
    transformFromProps ?? (sourceKind === 'emitted' ? undefined : sourceParameters.transform);

  const transformedSource = useTransformCode(
    { code, language: sourceKind === 'emitted' ? snippet?.language : undefined },
    activeTransformer,
    storyContext
  );

  if (sourceParameters.code !== undefined) {
    return { code: sourceParameters.code };
  }

  return transformedSource;
};

// state is used by the Canvas block, which also calls useSourceProps
type PureSourceProps = ComponentProps<typeof PureSource>;

export const useSourceProps = (
  props: SourceProps,
  docsContext: DocsContextProps,
  sourceContext: SourceContextProps,
  serviceSnippet = '',
  serviceWarning?: string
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

  useArgsIfDefined(props.code === undefined ? story : undefined, docsContext);

  const storyContext = story ? docsContext.getStoryContext(story) : {};

  const argsForSource = props.__forceInitialArgs
    ? storyContext.initialArgs
    : storyContext.unmappedArgs;

  const sourceLookup = story ? getStorySource(story.id, argsForSource, sourceContext) : null;
  const source = sourceLookup?.source;

  const { code: transformedCode, language: snippetLanguage } = useCode({
    snippet: source,
    serviceSnippet,
    storyContext: { ...storyContext, args: argsForSource },
    typeFromProps: props.type as SourceType,
    transformFromProps: props.transform,
    hasCurrentSource: sourceLookup?.hasCurrentSource ?? false,
  });

  if ('of' in props && of === undefined) {
    throw new InvalidBlockOfPropError();
  }

  const sourceParameters = (story?.parameters?.docs?.source || {}) as SourceParameters;
  let format = props.format;

  const language = props.language ?? sourceParameters.language;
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

  format = source?.format ?? true;

  let warning: string | undefined;
  if (transformedCode === serviceSnippet) {
    warning = serviceWarning;
  } else if (transformedCode === source?.code) {
    warning = source.warning;
  }

  return {
    code: transformedCode,
    format,
    language: language ?? snippetLanguage ?? 'jsx',
    dark,
    warning,
  };
};

const SourceWithStoryDocsSnippet: FC<
  SourceProps & {
    docsContext: DocsContextProps;
    sourceContext: SourceContextProps;
    story: PreparedStory;
  }
> = ({ story, docsContext, sourceContext, ...props }) => {
  // The story context holds the args before and after mapping; the snippet fills those before, as
  // the static snippet reads them. `argsUpdate` only signals when to read it again.
  const [argsUpdate] = useArgs(story, docsContext);
  const args = useMemo(
    () => {
      const { unmappedArgs, initialArgs } = docsContext.getStoryContext(story);
      return { unmappedArgs: props.__forceInitialArgs ? initialArgs : unmappedArgs, initialArgs };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `argsUpdate` is the trigger
    [argsUpdate, story, docsContext, props.__forceInitialArgs]
  );
  const { data } = useServiceStoryLiveSnippet(story, args);
  const serviceSnippet = data?.snippet ?? '';
  const serviceWarning = data?.warning;
  const sourceProps = useSourceProps(
    props,
    docsContext,
    sourceContext,
    serviceSnippet,
    serviceWarning
  );
  return <PureSource {...sourceProps} />;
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

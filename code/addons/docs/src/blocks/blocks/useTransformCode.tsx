import { useEffect, useState } from 'react';

import { logger } from 'storybook/internal/client-logger';
import type { Args, StoryContext } from 'storybook/internal/csf';
import { hideArgTypes } from 'storybook/internal/docs-tools';

import type { SourceItem } from './SourceContainer.tsx';

type ReducedStoryContext = Omit<
  StoryContext<any, Args>,
  'abortSignal' | 'canvasElement' | 'step' | 'context'
>;

// `pending` says an async transform has not answered yet, so there is no code to show.
type TransformedSource = Pick<SourceItem, 'code' | 'language'> & { pending?: boolean };

export function useTransformCode(
  source: TransformedSource,
  transform:
    | ((code: string, storyContext: ReducedStoryContext) => string | Promise<string>)
    | undefined,
  storyContext: ReducedStoryContext
): TransformedSource {
  const [completedSource, setCompletedSource] = useState<TransformedSource>();

  let transformed: string | Promise<string> = source.code;
  let transformError: unknown;
  // Code that is still to come is not transformed: its answer would stand in for the code's.
  if (transform && source.code) {
    try {
      transformed = transform(source.code, hideArgTypes(storyContext as StoryContext));
    } catch (error) {
      transformError = error;
    }
  }

  useEffect(() => {
    let active = true;
    const complete = (code: string) => {
      if (active) {
        setCompletedSource((current) =>
          current?.code === code && current.language === source.language
            ? current
            : { code, language: source.language }
        );
      }
    };

    if (transformError !== undefined) {
      logger.error(transformError);
    }

    if (typeof transformed === 'string') {
      // Empty code is code still to come, not an answer to keep.
      if (transformed) {
        complete(transformed);
      }
    } else {
      transformed.then(complete, (error) => {
        if (active) {
          logger.error(error);
          complete(source.code);
        }
      });
    }

    return () => {
      active = false;
    };
  });

  return typeof transformed === 'string'
    ? { code: transformed, language: source.language }
    : (completedSource ?? { code: '', pending: true });
}

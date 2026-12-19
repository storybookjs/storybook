import type { Context, FC, PropsWithChildren } from 'react';
import React, { createContext, useEffect, useState } from 'react';

import type {
  SupportedLanguage,
  SyntaxHighlighterFormatTypes,
} from 'storybook/internal/components';
import { SNIPPET_RENDERED } from 'storybook/internal/docs-tools';
import type { Args, DocsContextProps, StoryId } from 'storybook/internal/types';

import { stringify } from 'telejson';

type ArgsHash = string;
export function argsHash(args: Args): ArgsHash {
  return stringify(args, { maxDepth: 50 });
}

export interface SourceItem {
  code: string;
  format?: SyntaxHighlighterFormatTypes;
  language?: SupportedLanguage;
  /** Why `code` is an incomplete example, when it is one; see `StoryDoc.warning`. */
  warning?: string;
}

export type StorySources = Record<StoryId, Record<ArgsHash, SourceItem>>;

export interface SourceContextProps {
  sources: StorySources;
  latestSources?: Record<StoryId, SourceItem>;
  setSource?: (id: StoryId, item: SourceItem) => void;
}

export const SourceContext: Context<SourceContextProps> = createContext({ sources: {} });

type SnippetRenderedEvent = {
  id: StoryId;
  source: string;
  args?: Args;
  format?: SyntaxHighlighterFormatTypes;
  language?: SupportedLanguage;
  warning?: string;
};

export const UNKNOWN_ARGS_HASH = '--unknown--';

export const SourceContainer: FC<PropsWithChildren<{ channel: DocsContextProps['channel'] }>> = ({
  children,
  channel,
}) => {
  const [sources, setSources] = useState<StorySources>({});
  const [latestSources, setLatestSources] = useState<Record<StoryId, SourceItem>>({});

  useEffect(() => {
    const handleSnippetRendered = (
      idOrEvent: StoryId | SnippetRenderedEvent,
      inputSource: string | null = null,
      inputFormat: SyntaxHighlighterFormatTypes = false
    ) => {
      const {
        id,
        args = undefined,
        source,
        format,
        language = undefined,
        warning = undefined,
      } = typeof idOrEvent === 'string'
        ? {
            id: idOrEvent,
            source: inputSource,
            format: inputFormat,
          }
        : idOrEvent;

      const hash = args ? argsHash(args) : UNKNOWN_ARGS_HASH;
      // FIXME: In SB8.0 when we remove the Source block deprecations,
      // we should restore this optimizationand make the Source block
      // smarter about understanding when its args change.
      //
      // See https://github.com/storybookjs/storybook/pull/22807
      //
      // optimization: don't update if the source is the same
      // if (deepEqual(currentSource, { code: source, format })) return;

      setSources((current) => {
        const newSources = {
          ...current,
          [id]: {
            ...current[id],
            [hash]: { code: source || '', format, language, warning },
          },
        };

        return newSources;
      });
      setLatestSources((current) => ({
        ...current,
        [id]: { code: source || '', format, language, warning },
      }));
    };

    channel.on(SNIPPET_RENDERED, handleSnippetRendered);

    return () => channel.off(SNIPPET_RENDERED, handleSnippetRendered);
  }, []);

  return (
    <SourceContext.Provider value={{ sources, latestSources }}>{children}</SourceContext.Provider>
  );
};

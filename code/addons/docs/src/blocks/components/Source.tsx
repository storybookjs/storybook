import type { ComponentProps, FunctionComponent } from 'react';
import React from 'react';

import type { SupportedLanguage, SyntaxHighlighterProps } from 'storybook/internal/components';
import { StoryCode, SyntaxHighlighter } from 'storybook/internal/components';

import { ignoreSsrWarning, styled } from 'storybook/theming/emotion';
import { dedent } from 'ts-dedent';

import { EmptyBlock } from './EmptyBlock';
import { SnippetWarning } from './SnippetWarning';

const StyledSyntaxHighlighter: React.FunctionComponent<SyntaxHighlighterProps> = styled(
  SyntaxHighlighter
)(({ theme }) => ({
  // DocBlocks-specific styling and overrides
  fontSize: `${theme.typography.size.s2 - 1}px`,
  lineHeight: '19px',
  margin: '25px 0 40px',
  borderRadius: theme.appBorderRadius,
  boxShadow:
    theme.base === 'light' ? 'rgba(0, 0, 0, 0.10) 0 1px 3px 0' : 'rgba(0, 0, 0, 0.20) 0 2px 5px 0',
  'pre.prismjs': {
    padding: 20,
    background: 'inherit',
  },
}));

export enum SourceError {
  NO_STORY = 'There\u2019s no story here.',
  SOURCE_UNAVAILABLE = 'Oh no! The source is not available.',
}

export interface SourceCodeProps {
  /** The language the syntax highlighter uses for your story’s code */
  language?: SupportedLanguage;
  /** Use this to override the content of the source block. */
  code?: string;
  /** The formatter the syntax highlighter uses for your story’s code. */
  format?: ComponentProps<typeof SyntaxHighlighter>['format'];
  /** Display the source snippet in a dark mode. */
  dark?: boolean;
  /** Whether to show the copy button. Defaults to true. */
  copyable?: boolean;
}

export interface SourceProps extends SourceCodeProps {
  /** `code` written for a narrow place, shown where it suits the place better; see `StoryCode`. */
  narrow?: string;
  isLoading?: boolean;
  error?: SourceError;
  /** Why the snippet is an incomplete example, when it is one; see `StoryDoc.warning`. */
  warning?: string;
}

// As the code under a story: its palette, in light and dark, and its copy button.
const Code = styled(StoryCode)<{ dark?: boolean }>(({ theme, dark }) => ({
  margin: '25px 0 40px',
  border: `1px solid ${theme.appBorderColor}`,
  borderRadius: theme.appBorderRadius,
  overflow: 'hidden',
  ...(dark && { colorScheme: 'dark' }),
}));

const SourceSkeletonWrapper = styled.div(({ theme }) => ({
  background: theme.background.content,
  borderRadius: theme.appBorderRadius,
  border: `1px solid ${theme.appBorderColor}`,
  boxShadow:
    theme.base === 'light' ? 'rgba(0, 0, 0, 0.10) 0 1px 3px 0' : 'rgba(0, 0, 0, 0.20) 0 2px 5px 0',
  margin: '25px 0 40px',
  padding: '20px 20px 20px 22px',
}));

const SourceSkeletonPlaceholder = styled.div(({ theme }) => ({
  animation: `${theme.animation.glow} 1.5s ease-in-out infinite`,
  background: theme.appBorderColor,
  height: 17,
  marginTop: 1,
  width: '60%',

  [`&:first-child${ignoreSsrWarning}`]: {
    margin: 0,
  },
}));

const SourceSkeleton = () => (
  <SourceSkeletonWrapper>
    <SourceSkeletonPlaceholder />
    <SourceSkeletonPlaceholder style={{ width: '80%' }} />
    <SourceSkeletonPlaceholder style={{ width: '30%' }} />
    <SourceSkeletonPlaceholder style={{ width: '80%' }} />
  </SourceSkeletonWrapper>
);

/** Syntax-highlighted source code for a component (or anything!) */
const Source: FunctionComponent<SourceProps> = ({
  isLoading,
  error,
  language,
  code = '',
  narrow,
  dark,
  format = true,
  copyable = true,
  warning,
}) => {
  if (isLoading) {
    return <SourceSkeleton />;
  }
  if (error) {
    return <EmptyBlock>{error}</EmptyBlock>;
  }
  // The class of its language, as Prism's had it, for styles that pick a language.
  const lang = language ?? 'jsx';
  return (
    <Code
      className={`docblock-source sb-unstyled language-${lang}`}
      code={format === false ? code : dedent(code)}
      narrow={narrow}
      language={lang}
      dark={dark}
      copyable={copyable}
      tools={warning?.trim() && <SnippetWarning warning={warning} />}
    />
  );
};

export { Source, StyledSyntaxHighlighter };

import React, { useEffect, useState } from 'react';

import memoize from 'memoizerific';
// Importing the package root (for PrismLight) loads @types/react-syntax-highlighter's ambient
// `declare module` blocks, which type most deep ESM entrypoints; only the two entrypoints the
// @types package does not declare need suppression.
// @ts-expect-error untyped deep ESM entrypoint
import createElement from 'react-syntax-highlighter/dist/esm/create-element';
import bash from 'react-syntax-highlighter/dist/esm/languages/prism/bash';
import css from 'react-syntax-highlighter/dist/esm/languages/prism/css';
import graphql from 'react-syntax-highlighter/dist/esm/languages/prism/graphql';
// @ts-expect-error untyped deep ESM entrypoint
import jsExtras from 'react-syntax-highlighter/dist/esm/languages/prism/js-extras';
import json from 'react-syntax-highlighter/dist/esm/languages/prism/json';
import jsx from 'react-syntax-highlighter/dist/esm/languages/prism/jsx';
import md from 'react-syntax-highlighter/dist/esm/languages/prism/markdown';
import html from 'react-syntax-highlighter/dist/esm/languages/prism/markup';
import tsx from 'react-syntax-highlighter/dist/esm/languages/prism/tsx';
import typescript from 'react-syntax-highlighter/dist/esm/languages/prism/typescript';
import yml from 'react-syntax-highlighter/dist/esm/languages/prism/yaml';
import type { PrismLight } from 'react-syntax-highlighter';
import ReactSyntaxHighlighterRuntime from 'react-syntax-highlighter/dist/esm/prism-light';
import { styled } from 'storybook/theming/emotion';

import { ActionBar } from '../ActionBar/ActionBar.tsx';
import type { ScrollAreaProps } from '../ScrollArea/ScrollArea.tsx';
import { ScrollArea } from '../ScrollArea/ScrollArea.tsx';
import { useCopyButton } from '../../../shared/useCopyButton.ts';
import type {
  SyntaxHighlighterProps,
  SyntaxHighlighterRenderer,
  SyntaxHighlighterRendererProps,
} from './syntaxhighlighter-types.ts';

// Type the deep runtime import via the package root: the deep path is only
// typed through ambient `declare module` blocks in @types/react-syntax-highlighter,
// which declaration emit and type bundlers cannot reference by specifier.
const ReactSyntaxHighlighter: typeof PrismLight = ReactSyntaxHighlighterRuntime;

export const supportedLanguages = {
  jsextra: jsExtras,
  jsx,
  json,
  yml,
  md,
  bash,
  css,
  html,
  tsx,
  typescript,
  graphql,
};

Object.entries(supportedLanguages).forEach(([key, val]) => {
  ReactSyntaxHighlighter.registerLanguage(key, val);
});

const themedSyntax = memoize(2)((theme) =>
  Object.entries(theme.code || {}).reduce((acc, [key, val]) => ({ ...acc, [`* .${key}`]: val }), {})
);

export interface WrapperProps {
  bordered?: boolean;
  padded?: boolean;
  showLineNumbers?: boolean;
}

const Wrapper = styled.div<WrapperProps>(
  ({ theme }) => ({
    position: 'relative',
    display: 'flex',
    flexWrap: 'wrap',
    overflow: 'hidden',
    color: theme.color.defaultText,
    colorScheme: theme.base,
  }),
  ({ theme, bordered }) =>
    bordered
      ? {
          border: `1px solid ${theme.appBorderColor}`,
          borderRadius: theme.borderRadius,
          background: theme.background.content,
        }
      : {},
  ({ showLineNumbers }) =>
    showLineNumbers
      ? {
          // use the before pseudo element to display line numbers
          '.react-syntax-highlighter-line-number::before': {
            content: 'attr(data-line-number)',
          },
        }
      : {}
);

const UnstyledScroller = ({ children, className }: ScrollAreaProps) => (
  <ScrollArea horizontal vertical focusable className={className}>
    {children}
  </ScrollArea>
);
const inheritedText = {
  color: 'inherit',
  fontSize: 'inherit',
  lineHeight: 'inherit',
  letterSpacing: 'inherit',
};

// A project's global `body`, `div`, `pre`, `span` or `*` rules must not reach the code, so the
// scroller resets inherited text styles and every element inside it inherits explicitly.
const Scroller = styled(UnstyledScroller)(
  {
    flex: 1,
    flexShrink: 0,
    flexBasis: 'fit-content',
    maxWidth: '100%',
    color: 'inherit',
    fontSize: 'inherit',
    lineHeight: 'inherit',
    letterSpacing: 'normal',
    wordSpacing: 'normal',
    fontWeight: 'normal',
    fontStyle: 'normal',
    textAlign: 'start',
    textIndent: 0,
    textShadow: 'none',
    textTransform: 'none',
    '& div, & pre': inheritedText,
    '& span': { ...inheritedText, fontFamily: 'inherit', fontWeight: 'inherit' },
    '& .token.token': { background: 'none', textShadow: 'none' },
  },
  ({ theme }) => themedSyntax(theme)
);

export interface PreProps {
  padded?: boolean;
}

const Pre = styled.pre<PreProps>(({ theme, padded }) => ({
  display: 'flex',
  justifyContent: 'flex-start',
  margin: 0,
  padding: padded ? theme.layoutMargin : 0,
  border: 'none',
  borderRadius: 0,
  boxShadow: 'none',
  width: 'auto',
  height: 'auto',
  maxWidth: 'none',
  maxHeight: 'none',
  overflow: 'visible',
}));

/*
We can't use `code` since PrismJS races for it.
See https://github.com/storybookjs/storybook/issues/18090
 */
const Code = styled.div(({ theme }) => ({
  flex: 1,
  paddingLeft: 2, // TODO: To match theming/global.ts for now
  paddingRight: theme.layoutMargin,
  opacity: 1,
  fontFamily: theme.typography.fonts.mono,
}));

const processLineNumber = (row: any) => {
  const children = [...row.children];
  const lineNumberNode = children[0];
  const lineNumber = lineNumberNode.children[0].value;
  const processedLineNumberNode = {
    ...lineNumberNode,
    // empty the line-number element
    children: [],
    properties: {
      ...lineNumberNode.properties,
      className: lineNumberNode.properties.className.filter((name: string) => name !== 'comment'),
      // add a data-line-number attribute to line-number element, so we can access the line number with `content: attr(data-line-number)`
      'data-line-number': lineNumber,
      // remove the 'userSelect: none' style, which will produce extra empty lines when copy-pasting in firefox
      style: { ...lineNumberNode.properties.style, userSelect: 'auto' },
    },
  };
  children[0] = processedLineNumberNode;
  return { ...row, children };
};

/**
 * A custom renderer for handling `span.linenumber` element in each line of code, which is enabled
 * by default if no renderer is passed in from the parent component
 */
const defaultRenderer: SyntaxHighlighterRenderer = ({ rows, stylesheet, useInlineStyles }) => {
  return rows.map((node: any, i: number) => {
    return createElement({
      node: processLineNumber(node),
      stylesheet,
      useInlineStyles,
      key: `code-segement${i}`,
    });
  });
};

const wrapRenderer = (
  renderer: SyntaxHighlighterRenderer | undefined,
  showLineNumbers: boolean
) => {
  if (!showLineNumbers) {
    return renderer;
  }
  if (renderer) {
    return ({ rows, ...rest }: SyntaxHighlighterRendererProps) =>
      renderer({ rows: rows.map((row) => processLineNumber(row)), ...rest });
  }
  return defaultRenderer;
};

// copied from @types/react-syntax-highlighter/index.d.ts

export const SyntaxHighlighter = ({
  children,
  language = 'jsx',
  copyable = false,
  bordered = false,
  padded = false,
  format = true,
  formatter = undefined,
  className = undefined,
  showLineNumbers = false,
  ...rest
}: SyntaxHighlighterProps) => {
  if (typeof children !== 'string' || !children.trim()) {
    return null;
  }

  const [highlightableCode, setHighlightableCode] = useState('');

  useEffect(() => {
    if (formatter) {
      formatter(format, children).then(setHighlightableCode);
    } else {
      setHighlightableCode(children.trim());
    }
  }, [children, format, formatter]);

  const { children: copyChildren, buttonProps: copyButtonProps } = useCopyButton<string>({
    content: highlightableCode,
  });
  const renderer = wrapRenderer(rest.renderer, showLineNumbers);

  return (
    <Wrapper
      bordered={bordered}
      padded={padded}
      showLineNumbers={showLineNumbers}
      className={className}
    >
      <Scroller>
        <ReactSyntaxHighlighter
          padded={padded || bordered}
          language={language}
          showLineNumbers={showLineNumbers}
          showInlineLineNumbers={showLineNumbers}
          useInlineStyles={false}
          PreTag={Pre}
          CodeTag={Code}
          lineNumberContainerStyle={{}}
          {...rest}
          renderer={renderer}
        >
          {highlightableCode}
        </ReactSyntaxHighlighter>
      </Scroller>

      {copyable ? (
        <ActionBar
          actionItems={[
            {
              title: copyChildren,
              onClick: copyButtonProps.onClick,
            },
          ]}
          flexLayout
        />
      ) : null}
    </Wrapper>
  );
};

SyntaxHighlighter.registerLanguage = (
  ...args: Parameters<typeof ReactSyntaxHighlighter.registerLanguage>
) => ReactSyntaxHighlighter.registerLanguage(...args);

export default SyntaxHighlighter;

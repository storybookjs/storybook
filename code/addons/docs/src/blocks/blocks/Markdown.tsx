/* oxlint-disable react-classic/destructuring-assignment */
import React from 'react';

import PureMarkdown, { RuleType } from 'markdown-to-jsx';
import { dedent } from 'ts-dedent';

import { AnchorMdx, CodeOrSourceMdx, HeadersMdx } from './mdx';
import { withMdxComponentOverride } from './with-mdx-component-override';

// mirror props from markdown-to-jsx. From https://react-typescript-cheatsheet.netlify.app/docs/advanced/patterns_by_usecase#wrappingmirroring-a-component
type MarkdownProps = typeof PureMarkdown extends React.ComponentType<infer Props> ? Props : never;

const MarkdownImpl = (props: MarkdownProps) => {
  if (!props.children) {
    return null;
  }
  if (typeof props.children !== 'string') {
    throw new Error(
      dedent`The Markdown block only accepts children as a single string, but children were of type: '${typeof props.children}'
        This is often caused by not wrapping the child in a template string.
        
        This is invalid:
        <Markdown>
          # Some heading
          A paragraph
        </Markdown>

        Instead do:
        <Markdown>
        {\`
          # Some heading
          A paragraph
        \`}
        </Markdown>
      `
    );
  }
  return (
    <PureMarkdown
      {...props}
      options={{
        forceBlock: true,
        renderRule: (next, node) => {
          // CommonMark turns line endings in a code span into spaces, as MDX does. Without this,
          // inline code over several lines becomes a code block inside a paragraph, invalid HTML.
          if (node.type === RuleType.codeInline) {
            node.text = node.text.replaceAll('\n', ' ');
          }
          return next();
        },
          ...props?.options,
        overrides: {
          code: CodeOrSourceMdx,
          a: AnchorMdx,
          ...HeadersMdx,
          ...props?.options?.overrides,
        },
      }}
    />
  );
};

export const Markdown = withMdxComponentOverride('Markdown', MarkdownImpl);

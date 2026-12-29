import type { FC, PropsWithChildren } from 'react';
import React from 'react';

import { H2 } from 'storybook/internal/components';

import { HeaderMdx } from './mdx';
import { useHeadingAnchor } from './useHeadingAnchor.ts';
import { withMdxComponentOverride } from './with-mdx-component-override';

export { slugs } from './useHeadingAnchor.ts';

export interface HeadingProps {
  disableAnchor?: boolean;
}

const HeadingImpl: FC<PropsWithChildren<HeadingProps>> = ({
  children,
  disableAnchor,
  ...props
}) => {
  const tagID = useHeadingAnchor(children, disableAnchor);

  if (tagID === undefined) {
    return <H2>{children}</H2>;
  }
  return (
    <HeaderMdx as="h2" id={tagID} {...props}>
      {children}
    </HeaderMdx>
  );
};

export const Heading = withMdxComponentOverride('Heading', HeadingImpl);

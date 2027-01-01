import type { FC, PropsWithChildren } from 'react';
import React from 'react';

import { H3 } from 'storybook/internal/components';

import type { HeadingProps } from './Heading';
import { HeaderMdx } from './mdx';
import { useHeadingAnchor } from './useHeadingAnchor.ts';
import { withMdxComponentOverride } from './with-mdx-component-override';

const SubheadingImpl: FC<PropsWithChildren<HeadingProps>> = ({ children, disableAnchor }) => {
  const tagID = useHeadingAnchor(children, disableAnchor);

  if (tagID === undefined) {
    return <H3>{children}</H3>;
  }
  return (
    <HeaderMdx as="h3" id={tagID}>
      {children}
    </HeaderMdx>
  );
};

export const Subheading = withMdxComponentOverride('Subheading', SubheadingImpl);

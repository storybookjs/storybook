import type { FC } from 'react';
import React from 'react';

import { Anchor } from './Anchor';
import { Canvas } from './Canvas';
import { Description } from './Description';
import { Subheading } from './Subheading';
import type { DocsStoryProps } from './types';
import { useOf } from './useOf';
import { withMdxComponentOverride } from './with-mdx-component-override';

const DocsStoryImpl: FC<DocsStoryProps> = ({
  of,
  expanded = true,
  withToolbar: withToolbarProp = false,
  forceInitialArgs,
  __forceInitialArgs,
  __primary = false,
}) => {
  const { story } = useOf(of || 'story', ['story']);

  // Normalize the deprecated `__forceInitialArgs` alias once, so downstream blocks only read the
  // public prop. The default (false) preserves the behavior of <DocsStory> outside autodocs.
  const resolvedForceInitialArgs = forceInitialArgs ?? __forceInitialArgs ?? false;

  // use withToolbar from parameters or default to true in autodocs
  const withToolbar = story.parameters.docs?.canvas?.withToolbar ?? withToolbarProp;

  return (
    <Anchor storyId={__primary ? `primary--${story.id}` : story.id}>
      {expanded && (
        <>
          <Subheading>{story.name}</Subheading>
          <Description of={of} />
        </>
      )}
      <Canvas
        of={of}
        withToolbar={withToolbar}
        story={{ forceInitialArgs: resolvedForceInitialArgs, __primary }}
        source={{ forceInitialArgs: resolvedForceInitialArgs }}
      />
    </Anchor>
  );
};

export const DocsStory = withMdxComponentOverride('DocsStory', DocsStoryImpl);

import type { FC } from 'react';
import React from 'react';

import { styled } from 'storybook/theming/emotion';

import { Controls } from './Controls';
import { Description } from './Description';
import { Primary } from './Primary';
import { Stories } from './Stories';
import { Subtitle } from './Subtitle';
import { Title } from './Title';
import { useDocsStories } from './useDocsStories.ts';
import { usePrimaryStory } from './usePrimaryStory.ts';

// The primary story and its controls are one card where its code can be typed in: the controls
// stand right under the code, with its dividing line between them.
const PrimaryWithControls = styled.div({
  '&:has(.docblock-argstable-card) .sbdocs-preview': {
    marginBottom: 0,
    borderEndStartRadius: 0,
    borderEndEndRadius: 0,
  },
  '.docblock-argstable-card': {
    marginTop: 0,
    borderTop: 'none',
    borderStartStartRadius: 0,
    borderStartEndRadius: 0,
    // The story's card above draws the shadow there.
    clipPath: 'inset(0 -8px -8px -8px)',
  },
});

export const DocsPage: FC = () => {
  const primaryStory = usePrimaryStory();
  const isSingleStory = useDocsStories({ includePrimary: false }).length === 0;

  return (
    <>
      <Title />
      <Subtitle />
      <Description of="meta" />
      {isSingleStory && primaryStory ? <Description of={primaryStory.moduleExport} /> : null}
      <PrimaryWithControls>
        <Primary />
        <Controls />
      </PrimaryWithControls>
      {isSingleStory ? null : <Stories />}
    </>
  );
};

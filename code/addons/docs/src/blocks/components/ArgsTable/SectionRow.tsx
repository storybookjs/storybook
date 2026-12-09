import type { FC } from 'react';
import React, { useState } from 'react';

import { ChevronDownIcon, ChevronRightIcon } from '@storybook/icons';

import { lighten, transparentize } from 'polished';
import { styled } from 'storybook/theming/emotion';

type Level = 'section' | 'subsection';

export interface SectionRowProps {
  children?: React.ReactNode;
  label: string;
  level: Level;
  initialExpanded?: boolean;
  colSpan: number;
}

const ExpanderIconDown = styled(ChevronDownIcon)(({ theme }) => ({
  marginInlineEnd: 8,
  marginInlineStart: -10,
  marginTop: -2, // optical alignment
  height: 12,
  width: 12,
  color:
    theme.base === 'light'
      ? transparentize(0.25, theme.color.defaultText)
      : transparentize(0.3, theme.color.defaultText),
  border: 'none',
  display: 'inline-block',
}));

const ExpanderIconRight = styled(ChevronRightIcon)(({ theme }) => ({
  marginInlineEnd: 8,
  marginInlineStart: -10,
  marginTop: -2, // optical alignment
  height: 12,
  width: 12,
  color:
    theme.base === 'light'
      ? transparentize(0.25, theme.color.defaultText)
      : transparentize(0.3, theme.color.defaultText),
  border: 'none',
  display: 'inline-block',
  // Unlike the down chevron, this one points along the reading direction and has to mirror.
  // `:dir()` follows the resolved directionality, not the CSS `direction` property.
  '&:dir(rtl)': {
    transform: 'scaleX(-1)',
  },
}));

// A title is as wide as its band, not its cell: it takes no width of the name column, so it never
// breaks inside a word, and wraps only at a space when the whole band is too narrow for it. The
// card is the container, its band is the card less the padding at both ends.
const Title = styled.span({
  display: 'block',
  width: 0,
});

const FlexWrapper = styled.span({
  display: 'flex',
  width: 'calc(100cqi - 40px)',
  lineHeight: '20px',
  alignItems: 'center',
  overflowWrap: 'normal',
  // A click on the title goes to the band under it.
  pointerEvents: 'none',
});

const Caption = styled.span({
  paddingInlineStart: 12,
  fontWeight: 'normal',
});

const Section = styled.td(({ theme }) => ({
  position: 'relative',
  zIndex: 1,
  letterSpacing: '0.35em',
  textTransform: 'uppercase',
  fontWeight: theme.typography.weight.bold,
  fontSize: theme.typography.size.s1 - 1,
  color:
    theme.base === 'light'
      ? transparentize(0.4, theme.color.defaultText)
      : transparentize(0.6, theme.color.defaultText),
  background: `${theme.background.app} !important`,
  '& ~ td': {
    background: `${theme.background.app} !important`,
  },
}));

const Subsection = styled.td(({ theme }) => ({
  position: 'relative',
  zIndex: 1,
  fontWeight: theme.typography.weight.bold,
  fontSize: theme.typography.size.s2 - 1,
  background: theme.background.app,
}));

const StyledTd = styled.td({
  position: 'relative',
});

const StyledTr = styled.tr(({ theme }) => ({
  '&:hover > td': {
    backgroundColor: `${lighten(0.005, theme.background.app)} !important`,
    boxShadow: `${theme.color.mediumlight} 0 - 1px 0 0 inset`,
    cursor: 'row-resize',
  },
}));

const ClickIntercept = styled.button({
  // reset button style
  background: 'none',
  border: 'none',
  padding: '0',
  font: 'inherit',

  // add custom style
  position: 'absolute',
  top: 0,
  bottom: 0,
  left: 0,
  right: 0,
  height: '100%',
  width: '100%',
  color: 'transparent',
  cursor: 'row-resize !important',
});

export const SectionRow: FC<SectionRowProps> = ({
  level = 'section',
  label,
  children,
  initialExpanded = true,
  colSpan = 3,
}) => {
  const [expanded, setExpanded] = useState(initialExpanded);
  const Level = level === 'subsection' ? Subsection : Section;
  // @ts-expect-error (Converted from ts-ignore)
  const itemCount = children?.length || 0;
  const caption = level === 'subsection' ? `${itemCount} item${itemCount !== 1 ? 's' : ''}` : '';

  const helperText = `${expanded ? 'Hide' : 'Show'} ${
    level === 'subsection' ? itemCount : label
  } item${itemCount !== 1 ? 's' : ''}`;

  return (
    <>
      <StyledTr title={helperText}>
        <Level colSpan={1}>
          <ClickIntercept onClick={(e) => setExpanded(!expanded)} tabIndex={0}>
            {helperText}
          </ClickIntercept>
          <Title>
            <FlexWrapper>
              {expanded ? <ExpanderIconDown /> : <ExpanderIconRight />}
              {label}
              {expanded || !caption ? null : <Caption>{caption}</Caption>}
            </FlexWrapper>
          </Title>
        </Level>
        <StyledTd colSpan={colSpan - 1}>
          <ClickIntercept
            onClick={(e) => setExpanded(!expanded)}
            tabIndex={-1}
            style={{ outline: 'none' }}
          >
            {helperText}
          </ClickIntercept>
        </StyledTd>
      </StyledTr>
      {expanded ? children : null}
    </>
  );
};

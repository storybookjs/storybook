import React from 'react';

import { type API_KeyCollection, shortcutToHumanString } from 'storybook/manager-api';
import { styled } from 'storybook/theming/emotion';

const Keys = styled.span({ display: 'flex', flex: 'none', gap: 4 });

export const Key = styled.kbd(({ theme }) => ({
  padding: '0 6px',
  borderRadius: 3,
  fontFamily: theme.typography.fonts.base,
  fontSize: theme.typography.size.s1,
  lineHeight: '18px',
  background: theme.base === 'light' ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.1)',
  color: theme.color.defaultText,
}));

export const ShortcutKeys = ({ keys }: { keys?: API_KeyCollection }) =>
  keys ? (
    <Keys>
      {keys.map((key) => (
        <Key key={key}>{shortcutToHumanString([key])}</Key>
      ))}
    </Keys>
  ) : null;

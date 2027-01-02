import type { Theme } from 'storybook/theming/emotion';

import { darken } from 'polished';

export const getBlockBackgroundStyle: (theme: Theme) => object = (theme: Theme) => ({
  borderRadius: theme.appBorderRadius,
  background: theme.background.content,
  boxShadow:
    theme.base === 'light' ? 'rgba(0, 0, 0, 0.10) 0 1px 3px 0' : 'rgba(0, 0, 0, 0.20) 0 2px 5px 0',
  border: `1px solid ${theme.appBorderColor}`,
});

export const getSourceBackground = ({ base, background }: Theme): string => {
  if (base === 'light') {
    return 'rgba(0, 0, 0, 0.85)';
  }
  try {
    return darken(0.05, background.content);
  } catch {
    // `darken` throws for colors it cannot parse, such as CSS variables.
    return background.content;
  }
};

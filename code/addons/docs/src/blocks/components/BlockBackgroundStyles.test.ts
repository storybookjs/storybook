import { describe, expect, it } from 'vitest';

import { themes } from 'storybook/theming';
import { ensure } from 'storybook/theming/emotion';

import { getSourceBackground } from './BlockBackgroundStyles.tsx';

const themeWith = (base: 'light' | 'dark', appContentBg: string) =>
  ensure({ ...themes[base], appContentBg });

describe('getSourceBackground', () => {
  it('darkens the content background of a dark theme', () => {
    expect(getSourceBackground(themeWith('dark', '#333333'))).toBe('#262626');
  });

  it.each(['var(--background)', 'oklch(0.3 0.02 250)', 'linear-gradient(#111, #222)'])(
    'uses %s as it is, since its shade is only known to the browser',
    (content) => {
      expect(getSourceBackground(themeWith('dark', content))).toBe(content);
    }
  );

  it('uses a translucent black for a light theme', () => {
    expect(getSourceBackground(themeWith('light', 'var(--background)'))).toBe(
      'rgba(0, 0, 0, 0.85)'
    );
  });
});

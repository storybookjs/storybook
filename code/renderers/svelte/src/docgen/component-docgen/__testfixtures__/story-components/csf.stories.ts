import type { Meta } from '@storybook/svelte';

import Button from './Button.svelte';
// Markup reads a tag without a capital as an HTML element.
import icon from './Icon.svelte';
import { Card, Icon as Glyph, Theme } from './ui';
import * as UI from './ui';

const parts = { Glyph, glyph: Glyph };

export default { component: Button, args: { theme: Theme.dark } } satisfies Meta<typeof Button>;

export const Primary = { args: { label: 'Save' } };
export const WithIcon = {
  render: () => ({ Component: UI.Icon, props: { name: 'star' } }),
  parameters: { icons: [icon, parts.Glyph, parts.glyph] },
};

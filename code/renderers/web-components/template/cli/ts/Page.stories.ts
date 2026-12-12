import preview from '../../.storybook/preview';

import * as HeaderStories from './Header.stories';
import type { PageProps } from './Page';
import { html } from 'lit';

import './Page';

const meta = preview.type<{ args: PageProps }>().meta({
  title: 'Example/Page',
  component: 'demo-page',
  render: (args: PageProps) => html`
    <demo-page
      .user=${args.user}
      .onLogin=${args.onLogin}
      .onLogout=${args.onLogout}
      .onCreateAccount=${args.onCreateAccount}
    ></demo-page>
  `,
});

export const LoggedIn = meta.story({
  args: {
    // More on composing args: https://storybook.js.org/docs/writing-stories/args#args-composition
    ...HeaderStories.LoggedIn.input.args,
  },
});

export const LoggedOut = meta.story({
  args: {
    ...HeaderStories.LoggedOut.input.args,
  },
});

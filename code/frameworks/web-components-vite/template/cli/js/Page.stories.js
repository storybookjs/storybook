import preview from '../../.storybook/preview';
import { html } from 'lit';
import * as HeaderStories from './Header.stories';

import './Page';

const meta = preview.meta({
  title: 'Example/Page',
  component: 'demo-page',
  render: (args) => html`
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

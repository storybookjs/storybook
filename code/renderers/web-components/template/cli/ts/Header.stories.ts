import preview from '../../.storybook/preview';

import { fn } from 'storybook/test';

import type { HeaderProps } from './Header';
import { html } from 'lit';

import './Header';

const meta = preview.type<{ args: HeaderProps }>().meta({
  title: 'Example/Header',
  component: 'demo-header',
  // This component will have an automatically generated Autodocs entry: https://storybook.js.org/docs/writing-docs/autodocs
  tags: ['autodocs'],
  render: (args: HeaderProps) => html`
    <demo-header
      .user=${args.user}
      .onLogin=${args.onLogin}
      .onLogout=${args.onLogout}
      .onCreateAccount=${args.onCreateAccount}
    ></demo-header>
  `,
  args: {
    onLogin: fn(),
    onLogout: fn(),
    onCreateAccount: fn(),
  },
});

export const LoggedIn = meta.story({
  args: {
    user: {
      name: 'Jane Doe',
    },
  },
});

export const LoggedOut = meta.story({
  args: {},
});

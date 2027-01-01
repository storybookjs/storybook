import React from 'react';

import type { Decorator } from '@storybook/react-vite';

import { actions as makeActions } from 'storybook/actions';
import { expect, within } from 'storybook/test';

import { defaultShortcuts } from './defaultShortcuts.tsx';
import { ShortcutsScreen } from './shortcuts.tsx';

const actions = makeActions(
  'setShortcut',
  'restoreDefaultShortcut',
  'restoreAllDefaultShortcuts',
  'onClose'
);

export default {
  component: ShortcutsScreen,
  title: 'Settings/ShortcutsScreen',
  decorators: [
    ((StoryFn, c) => (
      <div
        style={{
          position: 'relative',
          height: 'calc(100vh)',
          width: 'calc(100vw)',
        }}
      >
        <StoryFn {...c} />
      </div>
    )) as Decorator,
  ],
};

export const Defaults = () => <ShortcutsScreen shortcutKeys={defaultShortcuts} {...actions} />;
Defaults.storyName = 'default shortcuts';

export const WithoutBinding = {
  render: () => (
    <ShortcutsScreen shortcutKeys={{ ...defaultShortcuts, focusNav: [] }} {...actions} />
  ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await expect(await within(canvasElement).findByPlaceholderText('None')).toHaveValue('');
  },
};

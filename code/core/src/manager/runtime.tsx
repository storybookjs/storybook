import React from 'react';

import type { Channel } from 'storybook/internal/channels';
import { createBrowserChannel } from 'storybook/internal/channels';
import { CHANNEL_CREATED, CHANNEL_WS_DISCONNECT } from 'storybook/internal/core-events';
import type { Addon_Config, Addon_Types } from 'storybook/internal/types';

import { FailedIcon } from '@storybook/icons';

import type { API, AddonStore } from 'storybook/manager-api';
import { addons, types } from 'storybook/manager-api';
import { color } from 'storybook/theming/emotion';

import { ToolbarManager } from '../toolbar/components/ToolbarManager.tsx';
import { TOOLBAR_ID } from '../toolbar/constants.ts';
import { renderStorybookUI } from './index.tsx';
import Provider from './provider.ts';
import { watchForServerRestart } from './ws-reconnect.ts';

const WS_DISCONNECTED_NOTIFICATION_ID = 'CORE/WS_DISCONNECTED';
const WS_RELOADING_STORAGE_KEY = 'storybook:ws-reloading';
const WS_RELOAD_STABLE_MS = 5000;

// Register the toolbar in the manager
addons.register(TOOLBAR_ID, () =>
  addons.add(TOOLBAR_ID, {
    title: TOOLBAR_ID,
    type: types.TOOL,
    render: () => <ToolbarManager />,
  })
);

// Install the manager channel at module load, before the deferred render below and before any
// manager entry can read it. This guarantees `addons.getChannel()` returns the real channel in the
// manager runtime instead of falling back to a throwaway mock.
const channel = createBrowserChannel({ page: 'manager' });
addons.setChannel(channel);
channel.emit(CHANNEL_CREATED);

class ReactProvider extends Provider {
  addons: AddonStore = addons;

  channel: Channel = channel;

  wsDisconnected = false;

  getElements(type: Addon_Types) {
    return this.addons.getElements(type);
  }

  getConfig(): Addon_Config {
    return this.addons.getConfig();
  }

  handleAPI(api: API) {
    this.addons.loadAddons(api);

    let reloadedAfterDisconnect = false;
    try {
      reloadedAfterDisconnect = sessionStorage.getItem(WS_RELOADING_STORAGE_KEY) === '1';
      if (reloadedAfterDisconnect) {
        const stableTimer = setTimeout(() => {
          reloadedAfterDisconnect = false;
          try {
            sessionStorage.removeItem(WS_RELOADING_STORAGE_KEY);
          } catch {
            // Ignore storage errors in restricted contexts.
          }
        }, WS_RELOAD_STABLE_MS);
        this.channel.once(CHANNEL_WS_DISCONNECT, () => clearTimeout(stableTimer));
      }
    } catch {
      // Ignore storage errors in restricted contexts.
    }

    this.channel.once(CHANNEL_WS_DISCONNECT, () => {
      this.wsDisconnected = true;

      api.addNotification({
        id: WS_DISCONNECTED_NOTIFICATION_ID,
        content: {
          headline: 'Connection lost',
          subHeadline: 'Please restart your Storybook server and reload the page',
        },
        icon: <FailedIcon color={color.negative} />,
        link: undefined,
      });

      // If we already reloaded for a disconnect and the socket failed again before stabilizing,
      // stop auto-reloading so persistent WebSocket rejections do not cause a reload loop.
      if (globalThis.CONFIG_TYPE === 'DEVELOPMENT' && !reloadedAfterDisconnect) {
        watchForServerRestart({
          url: window.location.href,
          onReconnect: () => {
            try {
              sessionStorage.setItem(WS_RELOADING_STORAGE_KEY, '1');
            } catch {
              // Ignore storage errors in restricted contexts.
            }
            window.location.reload();
          },
        });
      }
    });
  }
}

const rootEl = document.getElementById('root');

// We need to wait for the script tag containing the global objects
// to be run by Webkit before rendering the UI. This is fine in most browsers.
setTimeout(() => {
  // @ts-expect-error (non strict)
  renderStorybookUI(rootEl, new ReactProvider());
}, 0);

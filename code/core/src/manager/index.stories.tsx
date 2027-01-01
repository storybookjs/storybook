import { Channel } from 'storybook/internal/channels';
import {
  CHANNEL_CREATED,
  CHANNEL_WS_DISCONNECT,
  PREVIEW_KEYDOWN,
} from 'storybook/internal/core-events';
import { MemoryRouter } from 'storybook/internal/router';
import type { Addon_Config, Addon_Types } from 'storybook/internal/types';
import type { API_PreparedStoryIndex } from 'storybook/internal/types';

import { FailedIcon } from '@storybook/icons';

import { HelmetProvider } from 'react-helmet-async';
import { getChannel, setChannel } from 'storybook/internal/channels';

import type { API, AddonStore } from 'storybook/manager-api';
import { addons } from 'storybook/manager-api';
import { expect, screen, waitFor, within } from 'storybook/test';
import { color } from 'storybook/theming/emotion';

import preview from '../../../.storybook/preview.tsx';
import { focusableUIElements } from '../manager-api/modules/layout.ts';
import { mockReducedMotion } from '../shared/utils/is-reduced-motion-enabled.story-helpers.ts';
import './components/review/review-service-story-helpers.ts';
import { Main } from './index.tsx';
import Provider from './provider.ts';

const WS_DISCONNECTED_NOTIFICATION_ID = 'CORE/WS_DISCONNECTED';
const MOCK_STORY_PATH = '/?path=/story/example-button--primary';

const originalChannel = getChannel();
const channel = new Channel({});

const originalGetItem = Storage.prototype.getItem;
const originalSetItem = Storage.prototype.setItem;
const originalClear = Storage.prototype.clear;

const mockStoryIndex: API_PreparedStoryIndex = {
  v: 5,
  entries: {
    'example-button--primary': {
      type: 'story',
      subtype: 'story',
      id: 'example-button--primary',
      title: 'Example/Button',
      name: 'Primary',
      importPath: './example-button.stories.tsx',
      parameters: {},
    },
  },
};

class ReactProvider extends Provider {
  addons: AddonStore;

  channel: Channel;

  wsDisconnected = false;

  constructor() {
    super();

    this.addons = addons;
    this.channel = channel;
  }

  getElements(type: Addon_Types) {
    return this.addons.getElements(type);
  }

  getConfig(): Addon_Config {
    return this.addons.getConfig();
  }

  handleAPI(api: API) {
    this.addons.loadAddons(api);

    // Initialize story index with mock data
    api.setIndex(mockStoryIndex).then(() => {
      // Mark preview as initialized so the iframe doesn't show a spinner
      api.setPreviewInitialized();

      // Set the current story to example-button--primary after the index is initialized
      // This navigates to the story URL, which will cause the iframe to load the correct story
      api.selectStory('example-button--primary', undefined, { viewMode: 'story' });
    });

    this.channel.on(CHANNEL_WS_DISCONNECT, () => {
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
    });
  }
}

const meta = preview.meta({
  title: 'Main',
  component: Main,
  args: {
    provider: new ReactProvider(),
  },
  parameters: {
    layout: 'fullscreen',
    chromatic: {
      disableSnapshot: true,
    },
  },
  beforeEach: () => {
    addons.setChannel(channel);
    channel.emit(CHANNEL_CREATED);

    Storage.prototype.getItem = () => null;
    Storage.prototype.setItem = () => {};
    Storage.prototype.clear = () => {};
  },
  afterEach: () => {
    if (originalChannel) {
      setChannel(originalChannel);
      addons.setChannel(originalChannel as Channel);
    }

    Storage.prototype.getItem = originalGetItem;
    Storage.prototype.setItem = originalSetItem;
    Storage.prototype.clear = originalClear;
  },
  decorators: [
    (Story) => (
      <HelmetProvider key="helmet.Provider">
        <MemoryRouter initialEntries={[MOCK_STORY_PATH]} key="location.provider">
          <Story />
        </MemoryRouter>
      </HelmetProvider>
    ),
  ],
});

export default meta;

export const Default = meta.story({});

export const ToggleSidebar = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByLabelText('Settings'));
    await userEvent.click(await screen.findByRole('button', { name: /Show sidebar/i }));
  },
});

export const ToggleToolbar = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByLabelText('Settings'));
    await userEvent.click(await screen.findByRole('button', { name: /Show toolbar/i }));
  },
});

export const TogglePanel = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByLabelText('Settings'));
    await userEvent.click(await screen.findByRole('button', { name: /Show addons panel/i }));
  },
});

export const RightPanel = meta.story({
  play: async ({ canvasElement, userEvent }) => {
    const panel = within(canvasElement.querySelector('#storybook-panel-root') as HTMLElement);
    await userEvent.click(await panel.findByLabelText('Move addon panel to right'));
  },
});

export const FullScreen = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /Enter full screen/i }));
  },
});

export const SidebarResizeAfterFullscreen = meta.story({
  play: async ({ canvas, userEvent, step }) => {
    const handle = await canvas.findByRole('separator', { name: 'Sidebar resize handle' });
    const initialWidth = Number(handle.getAttribute('aria-valuenow'));

    await step('Resize the sidebar with the keyboard', async () => {
      handle.focus();
      await userEvent.keyboard('{ArrowRight}');
      await waitFor(() => expect(handle).toHaveAttribute('aria-valuenow', `${initialWidth + 10}`));
    });

    await step('Enter and leave fullscreen', async () => {
      await userEvent.click(await canvas.findByRole('button', { name: /Enter full screen/i }));
      await waitFor(() => expect(handle).not.toBeInTheDocument());
      await userEvent.click(await canvas.findByRole('button', { name: /Exit full screen/i }));
    });

    const restoredHandle = await canvas.findByRole('separator', { name: 'Sidebar resize handle' });

    await step('Resize the restored sidebar with the mouse', async () => {
      await expect(restoredHandle).toHaveAttribute('aria-valuenow', `${initialWidth + 10}`);

      const { x, y, width, height } = restoredHandle.getBoundingClientRect();
      const start = { clientX: x + width / 2, clientY: y + height / 2 };
      await userEvent.pointer([
        { keys: '[MouseLeft>]', target: restoredHandle, coords: start },
        { coords: { ...start, clientX: start.clientX + 40 } },
        { keys: '[/MouseLeft]' },
      ]);
      await waitFor(() =>
        expect(Number(restoredHandle.getAttribute('aria-valuenow'))).toBeGreaterThan(
          initialWidth + 10
        )
      );
    });

    await step('Resize the restored sidebar with the keyboard', async () => {
      const draggedWidth = Number(restoredHandle.getAttribute('aria-valuenow'));
      restoredHandle.focus();
      await userEvent.keyboard('{ArrowRight}');
      await waitFor(() =>
        expect(restoredHandle).toHaveAttribute('aria-valuenow', `${draggedWidth + 10}`)
      );
    });
  },
});

export const ConnectionLost = meta.story({
  play: async () => {
    channel.emit(CHANNEL_WS_DISCONNECT, { code: 1006 });
  },
});

export const AboutPage = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByLabelText('Settings'));
    await userEvent.click(await screen.findByRole('link', { name: /About your Storybook/i }));
  },
});

export const GuidePage = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByLabelText('Settings'));
    await userEvent.click(await screen.findByRole('link', { name: /Onboarding guide/i }));
  },
});

export const FocusRegionShortcuts = meta.story({
  play: async ({ canvasElement, userEvent, step }) => {
    const regions = [
      ['sidebar', '1', focusableUIElements.sidebarRegion],
      ['preview area', '2', focusableUIElements.previewRegion],
      ['addon panel', '3', focusableUIElements.addonPanel],
    ] as const;

    for (const [name, key, id] of regions) {
      await step(`Focus the ${name} with its shortcut`, async () => {
        await userEvent.keyboard(key);
        const region = canvasElement.querySelector(`#${id}`) as HTMLElement;
        await waitFor(() => expect(region).toHaveFocus());
        // The landmark focus ring, in the theme's primary colour.
        const ring = getComputedStyle(region, '::after');
        expect(ring.outlineColor).toBe('rgb(255, 71, 133)');
        expect(ring.outlineStyle).toBe('solid');
        expect(ring.outlineWidth).toBe('2px');
      });
    }

    await step('The focus ring goes away once focus moves on', async () => {
      const panel = canvasElement.querySelector(
        `#${focusableUIElements.addonPanel}`
      ) as HTMLElement;
      await userEvent.tab();
      expect(panel).not.toHaveFocus();
      expect(getComputedStyle(panel, '::after').outlineStyle).toBe('none');
    });
  },
});

const pressInPreview = (iframe: HTMLElement, shiftKey: boolean) => {
  iframe.focus();
  channel.emit(PREVIEW_KEYDOWN, {
    event: { key: 'F6', code: 'F6', shiftKey, altKey: false, ctrlKey: false, metaKey: false },
  });
};

export const LandmarkNavigationFromPreview = meta.story({
  play: async ({ canvasElement, step }) => {
    const iframe = canvasElement.querySelector('#storybook-preview-iframe') as HTMLElement;

    await step('F6 moves to the landmark after the preview', async () => {
      pressInPreview(iframe, false);
      const panel = canvasElement.querySelector(`#${focusableUIElements.addonPanel}`)!;
      await waitFor(() => expect(panel).toHaveFocus());
    });

    await step('Only the landmark focus landed in is highlighted', async () => {
      const panel = canvasElement.querySelector(`#${focusableUIElements.addonPanel}`)!;
      const preview = canvasElement.querySelector(`#${focusableUIElements.previewRegion}`)!;
      await waitFor(() => expect(panel.getAnimations({ subtree: true })).toHaveLength(1));
      expect(preview.getAnimations({ subtree: true })).toHaveLength(0);
    });

    await step('Shift+F6 moves to the landmark before the preview', async () => {
      pressInPreview(iframe, true);
      const toolbar = canvasElement.querySelector('[aria-labelledby="sb-preview-toolbar-title"]');
      await waitFor(() => expect(toolbar).toHaveFocus());
    });
  },
});

export const LandmarkNavigationWithReducedMotion = meta.story({
  beforeEach: mockReducedMotion,
  play: async ({ canvasElement }) => {
    const iframe = canvasElement.querySelector('#storybook-preview-iframe') as HTMLElement;
    pressInPreview(iframe, false);

    const panel = canvasElement.querySelector(`#${focusableUIElements.addonPanel}`)!;
    await waitFor(() => expect(panel).toHaveFocus());
    expect(panel.getAnimations({ subtree: true })).toHaveLength(0);
  },
});

export const ShortcutsPage = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByLabelText('Settings'));
    await userEvent.click(await screen.findByRole('link', { name: /Keyboard shortcuts/i }));
  },
});

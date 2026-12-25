import process from 'node:process';

import { Channel } from 'storybook/internal/channels';
import {
  internal_UniversalStore,
  experimental_getStatusStore,
  experimental_getTestProviderStore,
} from 'storybook/internal/core-server';

import type { PreviewAnnotation, StoryIndex } from 'storybook/internal/types';

import type { BuilderOptions } from '@storybook/builder-vite';

import {
  ADDON_ID,
  CHILD_SHUTDOWN_TIMEOUT_MS,
  STATUS_TYPE_ID_A11Y,
  STATUS_TYPE_ID_COMPONENT_TEST,
  STORY_INDEX_CHANNEL_EVENT_NAME,
  storeOptions,
} from '../constants.ts';
import type { ErrorLike, FatalErrorEvent, StoreEvent, StoreState } from '../types.ts';
import { TestManager } from './test-manager.ts';

// Destructure the imported functions for easier access
const UniversalStore = internal_UniversalStore;
const getStatusStore = experimental_getStatusStore;
const getTestProviderStore = experimental_getTestProviderStore;

let shuttingDown = false;

const sendToParent = (event: unknown) => {
  if (!shuttingDown) {
    process.send?.(event);
  }
};

const channel: Channel = new Channel({
  async: true,
  transport: {
    send: sendToParent,
    setHandler: (handler) => {
      process.on('message', handler);
    },
  },
});

(UniversalStore as any).__prepare(channel, UniversalStore.Environment.SERVER);

const store = UniversalStore.create<StoreState, StoreEvent>(storeOptions);

const testManager = new TestManager({
  store,
  componentTestStatusStore: getStatusStore(STATUS_TYPE_ID_COMPONENT_TEST),
  a11yStatusStore: getStatusStore(STATUS_TYPE_ID_A11Y),
  testProviderStore: getTestProviderStore(ADDON_ID),
  onReady: () => {
    sendToParent({ type: 'ready' });
  },
  onBusyChange: (busy) => {
    sendToParent({ type: 'runner-busy', busy });
  },
  storybookOptions: {
    configDir: process.env.STORYBOOK_CONFIG_DIR || '',
  } as any,
  configLoader: process.env.STORYBOOK_CONFIG_LOADER as BuilderOptions['configLoader'],
  previewAnnotations: JSON.parse(
    process.env.STORYBOOK_PREVIEW_ANNOTATIONS || '[]'
  ) as PreviewAnnotation[],
});

channel.on(STORY_INDEX_CHANNEL_EVENT_NAME, (index: StoryIndex) => {
  testManager.storyIndex = index;
});

const exit = (code = 0) => {
  channel.removeAllListeners();
  process.exit(code);
};

const shutdown = async () => {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  setTimeout(exit, CHILD_SHUTDOWN_TIMEOUT_MS).unref();

  try {
    await testManager.vitestManager.close();
  } catch {
    // Ignore teardown errors; the process exits next regardless.
  }
  exit();
};

process.on('message', (event: { type?: string } | null) => {
  if (event?.type === 'shutdown') {
    void shutdown();
  }
});

const createUnhandledErrorHandler = (message: string) => async (error: ErrorLike) => {
  if (shuttingDown) {
    return;
  }
  try {
    const payload: FatalErrorEvent['payload'] = {
      message,
      error: {
        message: error.message,
        name: error.name,
        stack: error.stack,
        cause: error.cause as ErrorLike,
      },
    };
    // Node.js will exit immediately in these situations, so we can't send an event via the universal store
    // because the process will exit before the event is sent.
    // we're sending it manually instead, so the parent process can forward it to the store.
    process.send?.({
      type: 'uncaught-error',
      payload,
    });
  } finally {
    exit(1);
  }
};

process.on(
  'uncaughtException',
  createUnhandledErrorHandler('Uncaught exception in the test runner process')
);
process.on(
  'unhandledRejection',
  createUnhandledErrorHandler('Unhandled rejection in the test runner process')
);

process.on('SIGINT', () => exit(0));
process.on('SIGTERM', () => exit(0));

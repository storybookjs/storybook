import * as CHANNELS from 'storybook/internal/channels';
import * as CLIENT_LOGGER from 'storybook/internal/client-logger';
import * as CORE_EVENTS from 'storybook/internal/core-events';
import * as PREVIEW_API_PORTABLE from 'storybook/internal/preview-api/portable';
import * as CORE_EVENTS_PREVIEW_ERRORS from 'storybook/internal/preview-errors';
import * as TYPES from 'storybook/internal/types';

import * as ACTIONS from 'storybook/actions';
import * as PREVIEW_API from 'storybook/preview-api';
import * as TEST from 'storybook/test';

import type { globalsNameReferenceMap } from './globals.ts';

// Here we map the name of a module to their VALUE in the global scope.
export const globalsNameValueMap: Required<Record<keyof typeof globalsNameReferenceMap, any>> = {
  // Deprecated, see globals.ts. `@storybook/global` only exported `globalThis` as `global`.
  '@storybook/global': {
    get global() {
      CLIENT_LOGGER.deprecate(
        '`@storybook/global` is deprecated and will be removed in Storybook 12, use `globalThis` instead. See https://github.com/storybookjs/storybook/blob/next/MIGRATION.md#storybookglobal-is-deprecated'
      );
      return globalThis;
    },
  },

  'storybook/test': TEST,
  'storybook/actions': ACTIONS,
  'storybook/preview-api': PREVIEW_API,

  'storybook/internal/channels': CHANNELS,
  'storybook/internal/client-logger': CLIENT_LOGGER,
  'storybook/internal/core-events': CORE_EVENTS,
  'storybook/internal/preview-api/portable': PREVIEW_API_PORTABLE,
  'storybook/internal/types': TYPES,
  'storybook/internal/preview-errors': CORE_EVENTS_PREVIEW_ERRORS,
  'storybook/internal/preview-api': PREVIEW_API,

  'storybook/internal/test/spy': TEST,
  'storybook/internal/test/expect': TEST,
  'storybook/internal/test/dom': TEST,
  'storybook/internal/test/user-event': TEST,
};

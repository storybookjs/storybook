import { definePreviewAddon } from 'storybook/internal/csf';

import { registerService } from '../../preview.ts';
import { storyComponentsServiceDef } from './definition.ts';

export default () =>
  definePreviewAddon({
    beforeAll: () => {
      if (globalThis.FEATURES?.docgenServer) {
        registerService(storyComponentsServiceDef);
      }
    },
  });

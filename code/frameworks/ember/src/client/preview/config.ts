import { enhanceArgTypes } from 'storybook/internal/docs-tools';
import type { ArgTypesEnhancer } from 'storybook/internal/types';

import './globals.ts';
import { extractArgTypes, extractComponentDescription } from './jsondoc.ts';

export { renderToCanvas } from './render.ts';

export const parameters = {
  renderer: 'ember',
  docs: {
    // Keep Ember's historical fixed height; this opts out of automatic Docs iframe resizing.
    story: { iframeHeight: '80px' },
    extractArgTypes,
    extractComponentDescription,
  },
};

export const argTypesEnhancers: ArgTypesEnhancer[] = [enhanceArgTypes];

import { enhanceArgTypes, extractComponentDescription } from 'storybook/internal/docs-tools';
import type { ArgTypesEnhancer, RenderFromCode } from 'storybook/internal/types';

import { isRuntimeOnly } from 'vue';

import { extractArgTypes } from './docgen/component-docgen/arg-types/extractArgTypes.ts';
import type { VueRenderer } from './types.ts';

export { render, renderToCanvas } from './render.ts';
export { decorateStory as applyDecorators } from './decorateStory.ts';
export { mount } from './mount.ts';

// Typed code is a template, which only a build of Vue with the template compiler draws.
export const renderFromCode: RenderFromCode<VueRenderer> | undefined = isRuntimeOnly()
  ? undefined
  : async (code, options) => (await import('./renderFromCode.ts')).renderFromCode(code, options);

export const parameters = {
  renderer: 'vue3',
  docs: {
    story: { inline: true },
    extractArgTypes,
    extractComponentDescription,
  },
};

export const argTypesEnhancers: ArgTypesEnhancer<VueRenderer>[] = [enhanceArgTypes];

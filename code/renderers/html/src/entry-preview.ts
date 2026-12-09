import { enhanceArgTypes } from 'storybook/internal/docs-tools';
import type { ArgTypesEnhancer, RenderFromCode } from 'storybook/internal/types';

import type { HtmlRenderer, Parameters } from './types.ts';

export const parameters: Parameters = { renderer: 'html' };

export { renderToCanvas, render } from './render.ts';

export const renderFromCode: RenderFromCode<HtmlRenderer> = async (code, options) =>
  (await import('./renderFromCode.ts')).renderFromCode(code, options);

export const argTypesEnhancers: ArgTypesEnhancer[] = [enhanceArgTypes];

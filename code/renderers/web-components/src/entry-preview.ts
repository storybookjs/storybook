import type { RenderFromCode } from 'storybook/internal/types';

import type { WebComponentsRenderer } from './types.ts';

export { render, renderToCanvas } from './render.ts';

export const renderFromCode: RenderFromCode<WebComponentsRenderer> = async (code, options) =>
  (await import('./renderFromCode.ts')).renderFromCode(code, options);

export const parameters = {
  renderer: 'web-components',
};

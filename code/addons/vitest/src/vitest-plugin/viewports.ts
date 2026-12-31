import type { Globals, Parameters } from 'storybook/internal/csf';
import { UnsupportedViewportDimensionError } from 'storybook/internal/preview-errors';

import { MINIMAL_VIEWPORTS } from 'storybook/viewport';
import type { ViewportMap } from 'storybook/viewport';

declare global {
  var __vitest_browser__: boolean;
}

export interface ViewportsParam {
  viewports?: ViewportMap;
  options?: ViewportMap;
  disable?: boolean;
  disabled?: boolean;
}

export interface ViewportsGlobal {
  value?: string;
  disable?: boolean;
}

const validPixelOrNumber = /^\d+(px)?$/;
const percentagePattern = /^(\d+(\.\d+)?%)$/;
const vwPattern = /^(\d+(\.\d+)?vw)$/;
const vhPattern = /^(\d+(\.\d+)?vh)$/;
const emRemPattern = /^(\d+)(em|rem)$/;

const parseDimension = (
  value: string,
  dimension: 'width' | 'height',
  viewport: { width: number; height: number }
) => {
  if (validPixelOrNumber.test(value)) {
    return Number.parseInt(value, 10);
  } else if (percentagePattern.test(value)) {
    const percentageValue = parseFloat(value) / 100;
    return Math.round(viewport[dimension] * percentageValue);
  } else if (vwPattern.test(value)) {
    const vwValue = parseFloat(value) / 100;
    return Math.round(viewport.width * vwValue);
  } else if (vhPattern.test(value)) {
    const vhValue = parseFloat(value) / 100;
    return Math.round(viewport.height * vhValue);
  } else if (emRemPattern.test(value)) {
    const emRemValue = Number.parseInt(value, 10);
    return emRemValue * 16;
  } else {
    throw new UnsupportedViewportDimensionError({ dimension, value });
  }
};

export const setViewport = async (parameters: Parameters = {}, globals: Globals = {}) => {
  const viewportsParam: ViewportsParam = parameters.viewport ?? {};
  const viewportsGlobal: ViewportsGlobal = globals.viewport ?? {};
  const isDisabled = viewportsParam.disable || viewportsParam.disabled;

  // Support new setting from globals
  const selectedViewport = !isDisabled ? viewportsGlobal.value : undefined;

  const vitestBrowser = await import('vitest/browser').catch(() => undefined);

  if (!vitestBrowser || !globalThis.__vitest_browser__) {
    return;
  }

  const options: ViewportMap = {
    ...MINIMAL_VIEWPORTS,
    ...viewportsParam.viewports,
    ...viewportsParam.options,
  };

  const { page, server } = vitestBrowser;
  const viewport = server.config.browser.viewport;
  let { width: viewportWidth, height: viewportHeight } = viewport;

  if (selectedViewport && selectedViewport in options) {
    const { styles } = options[selectedViewport];
    if (styles?.width && styles?.height) {
      const { width, height } = styles;
      viewportWidth = parseDimension(width, 'width', viewport);
      viewportHeight = parseDimension(height, 'height', viewport);
    }
  }

  // `page.viewport` is a round trip to the Vitest orchestrator, even when it has nothing to resize.
  if (globalThis.innerWidth === viewportWidth && globalThis.innerHeight === viewportHeight) {
    return;
  }

  await page.viewport(viewportWidth, viewportHeight);
};

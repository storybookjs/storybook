import type { Globals, Parameters } from 'storybook/internal/csf';
import { UnsupportedViewportDimensionError } from 'storybook/internal/preview-errors';

import { MINIMAL_VIEWPORTS } from 'storybook/viewport';
import type { ViewportMap } from 'storybook/viewport';

import { DEFAULT_VIEWPORT_DIMENSIONS } from '../constants.ts';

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

export { DEFAULT_VIEWPORT_DIMENSIONS };

const validPixelOrNumber = /^\d+(px)?$/;
const percentagePattern = /^(\d+(\.\d+)?%)$/;
const vwPattern = /^(\d+(\.\d+)?vw)$/;
const vhPattern = /^(\d+(\.\d+)?vh)$/;
const emRemPattern = /^(\d+)(em|rem)$/;

const parseDimension = (value: string, dimension: 'width' | 'height') => {
  if (validPixelOrNumber.test(value)) {
    return Number.parseInt(value, 10);
  } else if (percentagePattern.test(value)) {
    const percentageValue = parseFloat(value) / 100;
    return Math.round(DEFAULT_VIEWPORT_DIMENSIONS[dimension] * percentageValue);
  } else if (vwPattern.test(value)) {
    const vwValue = parseFloat(value) / 100;
    return Math.round(DEFAULT_VIEWPORT_DIMENSIONS.width * vwValue);
  } else if (vhPattern.test(value)) {
    const vhValue = parseFloat(value) / 100;
    return Math.round(DEFAULT_VIEWPORT_DIMENSIONS.height * vhValue);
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

  if (!globalThis.__vitest_browser__) {
    return;
  }

  let viewportWidth = DEFAULT_VIEWPORT_DIMENSIONS.width;
  let viewportHeight = DEFAULT_VIEWPORT_DIMENSIONS.height;

  if (selectedViewport) {
    const options: ViewportMap = {
      ...MINIMAL_VIEWPORTS,
      ...viewportsParam.viewports,
      ...viewportsParam.options,
    };
    if (selectedViewport in options) {
      const { styles } = options[selectedViewport];
      if (styles?.width && styles?.height) {
        const { width, height } = styles;
        viewportWidth = parseDimension(width, 'width');
        viewportHeight = parseDimension(height, 'height');
      }
    }
  }

  // Resizing is a round trip to the Vitest orchestrator, so skip it when the story's frame already
  // has the requested size. That is the common case: most stories use the default viewport.
  if (globalThis.innerWidth === viewportWidth && globalThis.innerHeight === viewportHeight) {
    return;
  }

  const { page } = await import('vitest/browser').catch(() => ({
    page: null,
  }));

  await page?.viewport(viewportWidth, viewportHeight);
};

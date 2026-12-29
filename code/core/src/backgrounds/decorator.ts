import type { DecoratorFunction } from 'storybook/internal/types';

import { useEffect } from 'storybook/preview-api';

import { PARAM_KEY } from './constants.ts';
import { DEFAULT_BACKGROUNDS } from './defaults.ts';
import type { BackgroundsParameters, GridConfig } from './types.ts';
import { isReduceMotionEnabled } from '../shared/utils/is-reduced-motion-enabled.ts';
import { addBackgroundStyle, addGridStyle, clearStyles } from './utils.ts';

const defaultGrid: GridConfig = {
  cellSize: 100,
  cellAmount: 10,
  opacity: 0.8,
};

const BG_SELECTOR_BASE = `addon-backgrounds`;
const GRID_SELECTOR_BASE = 'addon-backgrounds-grid';

export const withBackgroundAndGrid: DecoratorFunction = (StoryFn, context) => {
  const { globals = {}, parameters = {}, viewMode, id } = context;
  const {
    options = DEFAULT_BACKGROUNDS,
    disable,
    grid = defaultGrid,
  } = (parameters[PARAM_KEY] || {}) as NonNullable<BackgroundsParameters['backgrounds']>;
  const data = globals[PARAM_KEY] || {};
  const backgroundName: string | undefined = typeof data === 'string' ? data : data?.value;

  const item = backgroundName ? options[backgroundName] : undefined;
  const value = typeof item === 'string' ? item : item?.value || 'transparent';

  const showGrid = typeof data === 'string' ? false : data.grid || false;
  const shownBackground = !!item && !disable;

  const backgroundSelector =
    viewMode === 'docs'
      ? `#anchor--${id} .docs-story, #anchor--primary--${id} .docs-story, .docs-story:has(#story--${id}), .docs-story:has(#story--${id}--primary)`
      : '.sb-show-main';
  const gridSelector =
    viewMode === 'docs'
      ? `#anchor--${id} .docs-story, #anchor--primary--${id} .docs-story, .docs-story:has(#story--${id}), .docs-story:has(#story--${id}--primary)`
      : '.sb-show-main';

  const isLayoutPadded = parameters.layout === undefined || parameters.layout === 'padded';
  const defaultOffset = viewMode === 'docs' ? 20 : isLayoutPadded ? 16 : 0;
  const { cellAmount, cellSize, opacity, offsetX = defaultOffset, offsetY = defaultOffset } = grid;

  const backgroundSelectorId =
    viewMode === 'docs' ? `${BG_SELECTOR_BASE}-docs-${id}` : `${BG_SELECTOR_BASE}-color`;
  const backgroundTarget = viewMode === 'docs' ? id : null;

  useEffect(() => {
    const transitionStyle = isReduceMotionEnabled() ? '' : 'transition: background-color 0.3s;';
    const backgroundStyles = `
    ${backgroundSelector} {
      background: ${value} !important;
      ${transitionStyle}
      }`;

    if (!shownBackground) {
      clearStyles(backgroundSelectorId);
      return;
    }

    addBackgroundStyle(backgroundSelectorId, backgroundStyles, backgroundTarget);
  }, [backgroundSelector, backgroundSelectorId, backgroundTarget, shownBackground, value]);

  const gridSelectorId =
    viewMode === 'docs' ? `${GRID_SELECTOR_BASE}-docs-${id}` : `${GRID_SELECTOR_BASE}`;
  useEffect(() => {
    if (!showGrid) {
      clearStyles(gridSelectorId);
      return;
    }
    const gridSize = [
      `${cellSize * cellAmount}px ${cellSize * cellAmount}px`,
      `${cellSize * cellAmount}px ${cellSize * cellAmount}px`,
      `${cellSize}px ${cellSize}px`,
      `${cellSize}px ${cellSize}px`,
    ].join(', ');

    const gridStyles = `
        ${gridSelector} {
          background-size: ${gridSize} !important;
          background-position: ${offsetX}px ${offsetY}px, ${offsetX}px ${offsetY}px, ${offsetX}px ${offsetY}px, ${offsetX}px ${offsetY}px !important;
          background-blend-mode: difference !important;
          background-image: linear-gradient(rgba(130, 130, 130, ${opacity}) 1px, transparent 1px),
           linear-gradient(90deg, rgba(130, 130, 130, ${opacity}) 1px, transparent 1px),
           linear-gradient(rgba(130, 130, 130, ${opacity / 2}) 1px, transparent 1px),
           linear-gradient(90deg, rgba(130, 130, 130, ${
             opacity / 2
           }) 1px, transparent 1px) !important;
        }
      `;

    addGridStyle(gridSelectorId, gridStyles);
  }, [cellAmount, cellSize, gridSelector, gridSelectorId, showGrid, offsetX, offsetY, opacity]);

  return StoryFn();
};

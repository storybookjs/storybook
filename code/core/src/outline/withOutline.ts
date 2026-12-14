import type { DecoratorFunction } from 'storybook/internal/types';

import { useEffect } from 'storybook/internal/preview-api/portable';

import { PARAM_KEY } from './constants.ts';
import { addOutlineStyles, clearStyles } from './helpers.ts';
import outlineCSS from './outlineCSS.ts';

export const withOutline: DecoratorFunction = (StoryFn, context) => {
  const globals = context.globals || {};
  const isDisabled = context.parameters?.[PARAM_KEY]?.disable;
  const isActive = !isDisabled && [true, 'true'].includes(globals[PARAM_KEY]);
  const isInDocs = context.viewMode === 'docs';

  useEffect(() => {
    const selectorId = isInDocs ? `addon-outline-docs-${context.id}` : `addon-outline`;

    if (!isActive) {
      clearStyles(selectorId);
    } else {
      const selector = isInDocs ? `[data-story-block="true"]` : '.sb-show-main';
      addOutlineStyles(selectorId, outlineCSS(selector));
    }

    return () => {
      clearStyles(selectorId);
    };
  }, [isActive, isInDocs, context.id]);

  return StoryFn();
};

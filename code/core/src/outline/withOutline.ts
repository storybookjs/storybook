import type { DecoratorFunction } from 'storybook/internal/types';

import { useEffect, useMemo } from 'storybook/internal/preview-api/portable';

import { PARAM_KEY } from './constants.ts';
import { addOutlineStyles, clearStyles } from './helpers.ts';
import outlineCSS from './outlineCSS.ts';

export const withOutline: DecoratorFunction = (StoryFn, context) => {
  const globals = context.globals || {};
  const isDisabled = context.parameters?.[PARAM_KEY]?.disable;
  const isActive = !isDisabled && [true, 'true'].includes(globals[PARAM_KEY]);
  const isInDocs = context.viewMode === 'docs';

  const outlineStyles = useMemo(() => {
    const selector = isInDocs ? `[data-story-block="true"]` : '.sb-show-main';

    return outlineCSS(selector);
  }, [context]);

  useEffect(() => {
    const selectorId = isInDocs ? `addon-outline-docs-${context.id}` : `addon-outline`;

    if (!isActive) {
      clearStyles(selectorId);
    } else {
      addOutlineStyles(selectorId, outlineStyles);
    }

    return () => {
      clearStyles(selectorId);
    };
  }, [isActive, outlineStyles, context]);

  return StoryFn();
};

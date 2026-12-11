import type { DecoratorFunction } from 'storybook/internal/types';

import { useEffect } from 'storybook/preview-api';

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
      // The stylesheet is built here and not on every render: it is long, and most stories never
      // turn the outline on.
      addOutlineStyles(
        selectorId,
        outlineCSS(isInDocs ? `[data-story-block="true"]` : '.sb-show-main')
      );
    }

    return () => {
      clearStyles(selectorId);
    };
  }, [isActive, isInDocs, context.id]);

  return StoryFn();
};

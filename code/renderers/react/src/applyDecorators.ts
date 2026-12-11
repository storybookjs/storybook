import React from 'react';

import type { DecoratorFunction, LegacyStoryFn } from 'storybook/internal/types';

import { defaultDecorateStory } from 'storybook/internal/preview-api/portable';

import type { ReactRenderer } from './types.ts';

export const applyDecorators = (
  storyFn: LegacyStoryFn<ReactRenderer>,
  decorators: DecoratorFunction<ReactRenderer>[]
): LegacyStoryFn<ReactRenderer> => {
  return defaultDecorateStory((context) => React.createElement(storyFn, context), decorators);
};

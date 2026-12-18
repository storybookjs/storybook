import type { DecoratorFunction } from 'storybook/internal/types';

export const withPresetTheme: DecoratorFunction = (storyFn) => storyFn();

export const decorators = [withPresetTheme];

export const parameters = { presetTheme: true };

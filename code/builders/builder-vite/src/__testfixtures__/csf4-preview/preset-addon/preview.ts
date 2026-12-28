import type { DecoratorFunction } from 'storybook/internal/types';

export const withPresetAddon: DecoratorFunction = (storyFn) => storyFn();

export const decorators = [withPresetAddon];

export const parameters = { presetAddon: true };

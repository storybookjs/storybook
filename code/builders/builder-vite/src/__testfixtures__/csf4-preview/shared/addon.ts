import { definePreviewAddon } from 'storybook/internal/csf';
import type { DecoratorFunction } from 'storybook/internal/types';

export const withSharedAddon: DecoratorFunction = (storyFn) => storyFn();

export default definePreviewAddon({
  decorators: [withSharedAddon],
  parameters: { sharedAddon: true },
});

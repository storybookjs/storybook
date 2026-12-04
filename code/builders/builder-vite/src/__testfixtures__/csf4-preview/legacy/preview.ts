import type { DecoratorFunction, ProjectAnnotations, Renderer } from 'storybook/internal/types';

export const withLegacyPreview: DecoratorFunction = (storyFn) => storyFn();

const preview: ProjectAnnotations<Renderer> = {
  decorators: [withLegacyPreview],
  parameters: {
    backgrounds: {
      options: {
        light: { name: 'Light', value: '#fff' },
        dark: { name: 'Dark', value: '#000' },
      },
    },
  },
  initialGlobals: {
    backgrounds: { value: 'light' },
  },
};

export default preview;

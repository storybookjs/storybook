import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { AspectRatio } from '@/components/ui/aspect-ratio';

/** Displays content within a desired ratio. */
const meta = {
  title: 'Components/Aspect Ratio',
  component: AspectRatio,
} satisfies Meta<typeof AspectRatio>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: { AspectRatio },
    template: `
      <AspectRatio :ratio="16 / 9" class="bg-muted rounded-lg">
        <img
          src="https://images.unsplash.com/photo-1588345921523-c2dcdb7f1dcd?w=800&dpr=2&q=80"
          alt="Photo by Drew Beamer"
          fill
          class="h-full w-full rounded-lg object-cover dark:brightness-[0.2] dark:grayscale"
        >
      </AspectRatio>`,
  }),
};

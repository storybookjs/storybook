import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { Slider } from '@/components/ui/slider';

/** An input where the user selects a value from within a given range. */
const meta = {
  title: 'Components/Slider',
  component: Slider,
} satisfies Meta<typeof Slider>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: { Slider },
    template: `
      <Slider
        :default-value="[50]"
        :max="100"
        :step="1"
        class="w-[60%]"
      />`,
  }),
};

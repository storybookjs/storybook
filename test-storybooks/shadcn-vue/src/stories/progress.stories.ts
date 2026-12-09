import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { onMounted, ref } from 'vue';
import { Progress } from '@/components/ui/progress';

/**
 * Displays an indicator showing the completion progress of a task, typically displayed as a progress bar.
 */
const meta = {
  title: 'Components/Progress',
  component: Progress,
} satisfies Meta<typeof Progress>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: { Progress },
    setup() {
      const progress = ref(13);

      onMounted(() => {
        const timer = setTimeout(() => {
          progress.value = 66;
        }, 500);

        return () => clearTimeout(timer);
      });

      return { progress };
    },
    template: `
      <Progress :model-value="progress" class="w-[60%]" />`,
  }),
};

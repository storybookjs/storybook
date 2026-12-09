import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { Textarea } from '@/components/ui/textarea';

/** Displays a form textarea or a component that looks like a textarea. */
const meta = {
  title: 'Components/Textarea',
  component: Textarea,
} satisfies Meta<typeof Textarea>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: { Textarea },
    template: `
      <Textarea placeholder="Type your message here." />`,
  }),
};

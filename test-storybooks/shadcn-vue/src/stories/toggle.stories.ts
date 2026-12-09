import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { Bold, Italic, Underline } from '@lucide/vue';
import { Toggle } from '@/components/ui/toggle';

/** A two-state button that can be either on or off. */
const meta = {
  title: 'Components/Toggle',
  component: Toggle,
} satisfies Meta<typeof Toggle>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: { Bold, Toggle },
    template: `
      <Toggle aria-label="Toggle bold">
        <Bold class="h-4 w-4" />
      </Toggle>`,
  }),
};

export const Default: Story = {
  render: () => ({
    components: { Bold, Toggle },
    template: `
      <Toggle aria-label="Toggle bold">
        <Bold class="h-4 w-4" />
      </Toggle>`,
  }),
};

export const Outline: Story = {
  render: () => ({
    components: { Bold, Toggle },
    template: `
      <Toggle variant="outline" aria-label="Toggle bold">
        <Bold />
      </Toggle>`,
  }),
};

export const WithText: Story = {
  render: () => ({
    components: { Italic, Toggle },
    template: `
      <Toggle aria-label="Toggle italic">
        <Italic />
        Italic
      </Toggle>`,
  }),
};

export const Small: Story = {
  render: () => ({
    components: { Italic, Toggle },
    template: `
      <Toggle size="sm" aria-label="Toggle italic">
        <Italic />
      </Toggle>`,
  }),
};

export const Large: Story = {
  render: () => ({
    components: { Italic, Toggle },
    template: `
      <Toggle size="lg" aria-label="Toggle italic">
        <Italic />
      </Toggle>`,
  }),
};

export const Disabled: Story = {
  render: () => ({
    components: { Underline, Toggle },
    template: `
      <Toggle aria-label="Toggle underline" disabled>
        <Underline class="h-4 w-4" />
      </Toggle>`,
  }),
};

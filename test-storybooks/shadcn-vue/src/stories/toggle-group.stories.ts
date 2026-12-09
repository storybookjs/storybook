import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { Bold, Italic, Underline } from '@lucide/vue';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

/** A set of two-state buttons that can be toggled on or off. */
const meta = {
  title: 'Components/Toggle Group',
  component: ToggleGroup,
} satisfies Meta<typeof ToggleGroup>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: { Bold, Italic, Underline, ToggleGroup, ToggleGroupItem },
    template: `
      <ToggleGroup variant="outline" type="multiple">
        <ToggleGroupItem value="bold" aria-label="Toggle bold">
          <Bold class="h-4 w-4" />
        </ToggleGroupItem>
        <ToggleGroupItem value="italic" aria-label="Toggle italic">
          <Italic class="h-4 w-4" />
        </ToggleGroupItem>
        <ToggleGroupItem value="underline" aria-label="Toggle underline">
          <Underline class="h-4 w-4" />
        </ToggleGroupItem>
      </ToggleGroup>`,
  }),
};

export const Default: Story = {
  render: () => ({
    components: { Bold, Italic, Underline, ToggleGroup, ToggleGroupItem },
    template: `
      <ToggleGroup type="multiple">
        <ToggleGroupItem value="bold" aria-label="Toggle bold">
          <Bold class="h-4 w-4" />
        </ToggleGroupItem>
        <ToggleGroupItem value="italic" aria-label="Toggle italic">
          <Italic class="h-4 w-4" />
        </ToggleGroupItem>
        <ToggleGroupItem value="strikethrough" aria-label="Toggle strikethrough">
          <Underline class="h-4 w-4" />
        </ToggleGroupItem>
      </ToggleGroup>`,
  }),
};

export const Outline: Story = {
  render: () => ({
    components: { Bold, Italic, Underline, ToggleGroup, ToggleGroupItem },
    template: `
      <ToggleGroup variant="outline" type="multiple">
        <ToggleGroupItem value="bold" aria-label="Toggle bold">
          <Bold class="h-4 w-4" />
        </ToggleGroupItem>
        <ToggleGroupItem value="italic" aria-label="Toggle italic">
          <Italic class="h-4 w-4" />
        </ToggleGroupItem>
        <ToggleGroupItem value="underline" aria-label="Toggle underline">
          <Underline class="h-4 w-4" />
        </ToggleGroupItem>
      </ToggleGroup>`,
  }),
};

export const Single: Story = {
  render: () => ({
    components: { Bold, Italic, Underline, ToggleGroup, ToggleGroupItem },
    template: `
      <ToggleGroup type="single">
        <ToggleGroupItem value="bold" aria-label="Toggle bold">
          <Bold class="h-4 w-4" />
        </ToggleGroupItem>
        <ToggleGroupItem value="italic" aria-label="Toggle italic">
          <Italic class="h-4 w-4" />
        </ToggleGroupItem>
        <ToggleGroupItem value="underline" aria-label="Toggle underline">
          <Underline class="h-4 w-4" />
        </ToggleGroupItem>
      </ToggleGroup>`,
  }),
};

export const Small: Story = {
  render: () => ({
    components: { Bold, Italic, Underline, ToggleGroup, ToggleGroupItem },
    template: `
      <ToggleGroup type="single" size="sm">
        <ToggleGroupItem value="bold" aria-label="Toggle bold">
          <Bold class="h-4 w-4" />
        </ToggleGroupItem>
        <ToggleGroupItem value="italic" aria-label="Toggle italic">
          <Italic class="h-4 w-4" />
        </ToggleGroupItem>
        <ToggleGroupItem value="underline" aria-label="Toggle underline">
          <Underline class="h-4 w-4" />
        </ToggleGroupItem>
      </ToggleGroup>`,
  }),
};

export const Large: Story = {
  render: () => ({
    components: { Bold, Italic, Underline, ToggleGroup, ToggleGroupItem },
    template: `
      <ToggleGroup type="multiple" size="lg">
        <ToggleGroupItem value="bold" aria-label="Toggle bold">
          <Bold class="h-4 w-4" />
        </ToggleGroupItem>
        <ToggleGroupItem value="italic" aria-label="Toggle italic">
          <Italic class="h-4 w-4" />
        </ToggleGroupItem>
        <ToggleGroupItem value="underline" aria-label="Toggle underline">
          <Underline class="h-4 w-4" />
        </ToggleGroupItem>
      </ToggleGroup>`,
  }),
};

export const Disabled: Story = {
  render: () => ({
    components: { Bold, Italic, Underline, ToggleGroup, ToggleGroupItem },
    template: `
      <ToggleGroup type="multiple" disabled>
        <ToggleGroupItem value="bold" aria-label="Toggle bold">
          <Bold class="h-4 w-4" />
        </ToggleGroupItem>
        <ToggleGroupItem value="italic" aria-label="Toggle italic">
          <Italic class="h-4 w-4" />
        </ToggleGroupItem>
        <ToggleGroupItem value="underline" aria-label="Toggle underline">
          <Underline class="h-4 w-4" />
        </ToggleGroupItem>
      </ToggleGroup>`,
  }),
};

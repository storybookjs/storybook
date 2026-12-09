import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** Displays a form input field or a component that looks like an input field. */
const meta = {
  title: 'Components/Input',
  component: Input,
} satisfies Meta<typeof Input>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: { Input },
    template: `
      <Input type="email" placeholder="Email" />`,
  }),
};

export const Default: Story = {
  render: () => ({
    components: { Input },
    template: `
      <Input type="email" placeholder="Email" />`,
  }),
};

export const File: Story = {
  render: () => ({
    components: { Input, Label },
    template: `
      <div class="grid w-full max-w-sm items-center gap-1.5">
        <Label for="picture">Picture</Label>
        <Input id="picture" type="file" />
      </div>`,
  }),
};

export const Disabled: Story = {
  render: () => ({
    components: { Input },
    template: `
      <Input disabled type="email" placeholder="Email" />`,
  }),
};

export const WithLabel: Story = {
  render: () => ({
    components: { Input, Label },
    template: `
      <div class="grid w-full max-w-sm items-center gap-1.5">
        <Label for="email">Email</Label>
        <Input id="email" type="email" placeholder="Email" />
      </div>`,
  }),
};

export const WithButton: Story = {
  render: () => ({
    components: { Button, Input },
    template: `
      <div class="flex w-full max-w-sm items-center space-x-2">
        <Input type="email" placeholder="Email" />
        <Button type="submit">
          Subscribe
        </Button>
      </div>`,
  }),
};

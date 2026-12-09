import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';

/** A control that allows the user to toggle between checked and not checked. */
const meta = {
  title: 'Components/Switch',
  component: Switch,
} satisfies Meta<typeof Switch>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: { Label, Switch },
    template: `
      <div class="flex items-center space-x-2">
        <Switch id="airplane-mode" />
        <Label for="airplane-mode">Airplane Mode</Label>
      </div>`,
  }),
};

import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { BadgeCheckIcon } from '@lucide/vue';
import { Badge } from '@/components/ui/badge';

/** Displays a badge or a component that looks like a badge. */
const meta = {
  title: 'Components/Badge',
  component: Badge,
} satisfies Meta<typeof Badge>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: { BadgeCheckIcon, Badge },
    template: `
      <div class="flex flex-col items-center gap-2">
        <div class="flex w-full flex-wrap gap-2">
          <Badge>Badge</Badge>
          <Badge variant="secondary">
            Secondary
          </Badge>
          <Badge variant="destructive">
            Destructive
          </Badge>
          <Badge variant="outline">
            Outline
          </Badge>
        </div>
        <div class="flex w-full flex-wrap gap-2">
          <Badge
            variant="secondary"
            class="bg-blue-500 text-white dark:bg-blue-600"
          >
            <BadgeCheckIcon />
            Verified
          </Badge>
          <Badge class="h-5 min-w-5 rounded-full px-1 font-mono tabular-nums">
            8
          </Badge>
          <Badge
            class="h-5 min-w-5 rounded-full px-1 font-mono tabular-nums"
            variant="destructive"
          >
            99
          </Badge>
          <Badge
            class="h-5 min-w-5 rounded-full px-1 font-mono tabular-nums"
            variant="outline"
          >
            20+
          </Badge>
        </div>
      </div>`,
  }),
};

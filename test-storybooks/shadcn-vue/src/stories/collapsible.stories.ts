import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { ChevronsUpDown } from '@lucide/vue';
import { ref } from 'vue';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';

/** An interactive component which expands/collapses a panel. */
const meta = {
  title: 'Components/Collapsible',
  component: Collapsible,
} satisfies Meta<typeof Collapsible>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: { ChevronsUpDown, Button, Collapsible, CollapsibleContent, CollapsibleTrigger },
    setup() {
      const isOpen = ref(false);

      return { isOpen };
    },
    template: `
      <Collapsible
        v-model:open="isOpen"
        class="flex w-[350px] flex-col gap-2"
      >
        <div class="flex items-center justify-between gap-4 px-4">
          <h4 class="text-sm font-semibold">
            @peduarte starred 3 repositories
          </h4>
          <CollapsibleTrigger as-child>
            <Button variant="ghost" size="icon" class="size-8">
              <ChevronsUpDown />
              <span class="sr-only">Toggle</span>
            </Button>
          </CollapsibleTrigger>
        </div>
        <div class="rounded-md border px-4 py-2 font-mono text-sm">
          @radix-ui/primitives
        </div>
        <CollapsibleContent class="flex flex-col gap-2">
          <div class="rounded-md border px-4 py-2 font-mono text-sm">
            @radix-ui/colors
          </div>
          <div class="rounded-md border px-4 py-2 font-mono text-sm">
            @stitches/react
          </div>
        </CollapsibleContent>
      </Collapsible>`,
  }),
};

import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';

/** Augments native scroll functionality for custom, cross-browser styling. */
const meta = {
  title: 'Components/Scroll Area',
  component: ScrollArea,
} satisfies Meta<typeof ScrollArea>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: { ScrollArea, Separator },
    template: `
      <ScrollArea class="h-72 w-48 rounded-md border">
        <div class="p-4">
          <h4 class="mb-4 text-sm leading-none font-medium">
            Tags
          </h4>
          <div class="text-sm">
            v1.2.0-beta.50
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.49
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.48
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.47
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.46
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.45
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.44
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.43
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.42
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.41
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.40
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.39
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.38
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.37
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.36
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.35
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.34
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.33
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.32
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.31
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.30
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.29
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.28
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.27
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.26
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.25
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.24
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.23
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.22
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.21
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.20
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.19
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.18
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.17
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.16
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.15
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.14
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.13
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.12
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.11
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.10
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.9
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.8
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.7
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.6
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.5
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.4
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.3
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.2
          </div>
          <Separator class="my-2" />
          <div class="text-sm">
            v1.2.0-beta.1
          </div>
          <Separator class="my-2" />
        </div>
      </ScrollArea>`,
  }),
};

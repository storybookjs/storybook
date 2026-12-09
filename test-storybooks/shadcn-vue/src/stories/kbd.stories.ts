import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { SearchIcon } from '@lucide/vue';
import { Button } from '@/components/ui/button';
import { ButtonGroup } from '@/components/ui/button-group';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Kbd, KbdGroup } from '@/components/ui/kbd';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

/** Used to display textual user input from keyboard. */
const meta = {
  title: 'Components/Kbd',
  component: Kbd,
} satisfies Meta<typeof Kbd>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: { Kbd, KbdGroup },
    template: `
      <div class="flex flex-col items-center gap-4">
        <KbdGroup>
          <Kbd>⌘</Kbd>
          <Kbd>⇧</Kbd>
          <Kbd>⌥</Kbd>
          <Kbd>⌃</Kbd>
        </KbdGroup>

        <KbdGroup>
          <Kbd>Ctrl</Kbd>
          <span>+</span>
          <Kbd>B</Kbd>
        </KbdGroup>
      </div>`,
  }),
};

/**
 * Use the `KbdGroup` component to group keyboard keys together.
 */
export const Group: Story = {
  render: () => ({
    components: { Kbd, KbdGroup },
    template: `
      <div class="flex flex-col items-center gap-4">
        <p class="text-muted-foreground text-sm">
          Use
          <KbdGroup>
            <Kbd>Ctrl + B</Kbd>
            <Kbd>Ctrl + K</Kbd>
          </KbdGroup>
          to open the command palette
        </p>
      </div>`,
  }),
};

/**
 * Use the `Kbd` component inside a `Button` component to display a keyboard key inside a button.
 */
export const ButtonExample: Story = {
  name: 'Button',
  render: () => ({
    components: { Button, Kbd },
    template: `
      <div class="flex flex-wrap items-center gap-4">
        <Button variant="outline" size="sm" class="pr-2">
          Accept <Kbd>⏎</Kbd>
        </Button>
        <Button variant="outline" size="sm" class="pr-2">
          Cancel <Kbd>Esc</Kbd>
        </Button>
      </div>`,
  }),
};

/**
 * You can use the `Kbd` component inside a `Tooltip` component to display a tooltip with a keyboard key.
 */
export const TooltipExample: Story = {
  name: 'Tooltip',
  render: () => ({
    components: {
      Button,
      ButtonGroup,
      Kbd,
      KbdGroup,
      Tooltip,
      TooltipContent,
      TooltipProvider,
      TooltipTrigger,
    },
    template: `
      <div class="flex flex-wrap gap-4">
        <ButtonGroup>
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger as-child>
                <Button size="sm" variant="outline">
                  Save
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <div class="flex items-center gap-2">
                  Save Changes <Kbd>S</Kbd>
                </div>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger as-child>
                <Button size="sm" variant="outline">
                  Print
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <div class="flex items-center gap-2">
                  Print Document
                  <KbdGroup>
                    <Kbd>Ctrl</Kbd>
                    <Kbd>P</Kbd>
                  </KbdGroup>
                </div>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </ButtonGroup>
      </div>`,
  }),
};

/**
 * You can use the `Kbd` component inside a `InputGroupAddon` component to display a keyboard key inside an input group.
 */
export const InputGroupExample: Story = {
  name: 'Input Group',
  render: () => ({
    components: { SearchIcon, InputGroup, InputGroupAddon, InputGroupInput, Kbd },
    template: `
      <div class="flex w-full max-w-xs flex-col gap-6">
        <InputGroup>
          <InputGroupInput placeholder="Search..." />
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupAddon align="inline-end">
            <Kbd>⌘</Kbd>
            <Kbd>K</Kbd>
          </InputGroupAddon>
        </InputGroup>
      </div>`,
  }),
};

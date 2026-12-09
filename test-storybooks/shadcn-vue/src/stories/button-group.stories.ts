import type { Meta, StoryObj } from '@storybook/vue3-vite';
import {
  AlertTriangleIcon,
  ArchiveIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  AudioLinesIcon,
  BotIcon,
  CalendarPlusIcon,
  CheckIcon,
  ChevronDownIcon,
  ClockIcon,
  CopyIcon,
  ListFilterPlusIcon,
  MailCheckIcon,
  MinusIcon,
  MoreHorizontalIcon,
  PlusIcon,
  SearchIcon,
  ShareIcon,
  TagIcon,
  Trash2Icon,
  TrashIcon,
  UserRoundXIcon,
  VolumeOffIcon,
} from '@lucide/vue';
import { ref } from 'vue';
import { Button } from '@/components/ui/button';
import { ButtonGroup, ButtonGroupSeparator } from '@/components/ui/button-group';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

/** A container that groups related buttons together with consistent styling. */
const meta = {
  title: 'Components/Button Group',
  component: ButtonGroup,
} satisfies Meta<typeof ButtonGroup>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: {
      ArchiveIcon,
      ArrowLeftIcon,
      CalendarPlusIcon,
      ClockIcon,
      ListFilterPlusIcon,
      MailCheckIcon,
      MoreHorizontalIcon,
      TagIcon,
      Trash2Icon,
      Button,
      ButtonGroup,
      DropdownMenu,
      DropdownMenuContent,
      DropdownMenuGroup,
      DropdownMenuItem,
      DropdownMenuRadioGroup,
      DropdownMenuRadioItem,
      DropdownMenuSeparator,
      DropdownMenuSub,
      DropdownMenuSubContent,
      DropdownMenuSubTrigger,
      DropdownMenuTrigger,
    },
    setup() {
      const label = ref('personal');

      return { label };
    },
    template: `
      <ButtonGroup>
        <ButtonGroup class="hidden sm:flex">
          <Button variant="outline" size="icon" aria-label="Go Back">
            <ArrowLeftIcon />
          </Button>
        </ButtonGroup>
        <ButtonGroup>
          <Button variant="outline">
            Archive
          </Button>
          <Button variant="outline">
            Report
          </Button>
        </ButtonGroup>
        <ButtonGroup>
          <Button variant="outline">
            Snooze
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <Button variant="outline" size="icon" aria-label="More Options">
                <MoreHorizontalIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" class="w-52">
              <DropdownMenuGroup>
                <DropdownMenuItem>
                  <MailCheckIcon />
                  Mark as Read
                </DropdownMenuItem>
                <DropdownMenuItem>
                  <ArchiveIcon />
                  Archive
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem>
                  <ClockIcon />
                  Snooze
                </DropdownMenuItem>
                <DropdownMenuItem>
                  <CalendarPlusIcon />
                  Add to Calendar
                </DropdownMenuItem>
                <DropdownMenuItem>
                  <ListFilterPlusIcon />
                  Add to List
                </DropdownMenuItem>
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <TagIcon class="mr-2 size-4" />
                    Label As...
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    <DropdownMenuRadioGroup v-model="label">
                      <DropdownMenuRadioItem value="personal">
                        Personal
                      </DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="work">
                        Work
                      </DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="other">
                        Other
                      </DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem variant="destructive">
                  <Trash2Icon />
                  Trash
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </ButtonGroup>
      </ButtonGroup>`,
  }),
};

/**
 * Set the `orientation` prop to change the button group layout.
 */
export const Orientation: Story = {
  render: () => ({
    components: { MinusIcon, PlusIcon, Button, ButtonGroup },
    template: `
      <ButtonGroup
        orientation="vertical"
        aria-label="Media controls"
        class="h-fit"
      >
        <Button variant="outline" size="icon">
          <PlusIcon />
        </Button>
        <Button variant="outline" size="icon">
          <MinusIcon />
        </Button>
      </ButtonGroup>`,
  }),
};

/**
 * Control the size of buttons using the `size` prop on individual buttons.
 */
export const Size: Story = {
  render: () => ({
    components: { PlusIcon, Button, ButtonGroup },
    template: `
      <div class="flex flex-col items-start gap-8">
        <ButtonGroup>
          <Button variant="outline" size="sm">
            Small
          </Button>
          <Button variant="outline" size="sm">
            Button
          </Button>
          <Button variant="outline" size="sm">
            Group
          </Button>
          <Button variant="outline" size="icon-sm">
            <PlusIcon />
          </Button>
        </ButtonGroup>
        <ButtonGroup>
          <Button variant="outline">
            Default
          </Button>
          <Button variant="outline">
            Button
          </Button>
          <Button variant="outline">
            Group
          </Button>
          <Button variant="outline">
            <PlusIcon />
          </Button>
        </ButtonGroup>
        <ButtonGroup>
          <Button variant="outline" size="lg">
            Large
          </Button>
          <Button variant="outline" size="lg">
            Button
          </Button>
          <Button variant="outline" size="lg">
            Group
          </Button>
          <Button variant="outline" size="icon-lg">
            <PlusIcon />
          </Button>
        </ButtonGroup>
      </div>`,
  }),
};

/**
 * `<ButtonGroup>` components to create button groups with spacing.
 */
export const Nested: Story = {
  render: () => ({
    components: { ArrowLeftIcon, ArrowRightIcon, Button, ButtonGroup },
    template: `
      <ButtonGroup>
        <ButtonGroup>
          <Button variant="outline" size="sm">
            1
          </Button>
          <Button variant="outline" size="sm">
            2
          </Button>
          <Button variant="outline" size="sm">
            3
          </Button>
          <Button variant="outline" size="sm">
            4
          </Button>
          <Button variant="outline" size="sm">
            5
          </Button>
        </ButtonGroup>
        <ButtonGroup>
          <Button variant="outline" size="icon-sm" aria-label="Previous">
            <ArrowLeftIcon />
          </Button>
          <Button variant="outline" size="icon-sm" aria-label="Next">
            <ArrowRightIcon />
          </Button>
        </ButtonGroup>
      </ButtonGroup>`,
  }),
};

/**
 * The `ButtonGroupSeparator` component visually divides buttons within a group.
 *
 * Buttons with variant `outline` do not need a separator since they have a border. For other variants, a separator is recommended to improve the visual hierarchy.
 */
export const SeparatorExample: Story = {
  name: 'Separator',
  render: () => ({
    components: { Button, ButtonGroup, ButtonGroupSeparator },
    template: `
      <ButtonGroup>
        <Button variant="secondary" size="sm">
          Copy
        </Button>
        <ButtonGroupSeparator />
        <Button variant="secondary" size="sm">
          Paste
        </Button>
      </ButtonGroup>`,
  }),
};

/**
 * Create a split button group by adding two buttons separated by a `ButtonGroupSeparator`.
 */
export const Split: Story = {
  render: () => ({
    components: { PlusIcon, Button, ButtonGroup, ButtonGroupSeparator },
    template: `
      <ButtonGroup>
        <Button variant="secondary">
          Button
        </Button>
        <ButtonGroupSeparator />
        <Button size="icon" variant="secondary">
          <PlusIcon />
        </Button>
      </ButtonGroup>`,
  }),
};

/**
 * Wrap an `Input` component with buttons.
 */
export const InputExample: Story = {
  name: 'Input',
  render: () => ({
    components: { SearchIcon, Button, ButtonGroup, Input },
    template: `
      <ButtonGroup>
        <Input placeholder="Search..." />
        <Button variant="outline" aria-label="Search">
          <SearchIcon />
        </Button>
      </ButtonGroup>`,
  }),
};

/**
 * Wrap an `InputGroup` component to create complex input layouts.
 */
export const InputGroupExample: Story = {
  name: 'Input Group',
  render: () => ({
    components: {
      AudioLinesIcon,
      PlusIcon,
      Button,
      ButtonGroup,
      InputGroup,
      InputGroupAddon,
      InputGroupButton,
      InputGroupInput,
      Tooltip,
      TooltipContent,
      TooltipProvider,
      TooltipTrigger,
    },
    setup() {
      const voiceEnabled = ref(false);

      return { voiceEnabled };
    },
    template: `
      <ButtonGroup class="[--radius:9999rem]">
        <ButtonGroup>
          <Button variant="outline" size="icon" aria-label="Add">
            <PlusIcon />
          </Button>
        </ButtonGroup>
        <ButtonGroup class="flex-1">
          <InputGroup>
            <InputGroupInput
              :placeholder="voiceEnabled ? 'Record and send audio...' : 'Send a message...'"
              :disabled="voiceEnabled"
            />
            <InputGroupAddon align="inline-end">
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger as-child>
                    <InputGroupButton
                      :data-active="voiceEnabled"
                      class="data-[active=true]:bg-orange-100 data-[active=true]:text-orange-700 dark:data-[active=true]:bg-orange-800 dark:data-[active=true]:text-orange-100"
                      :aria-pressed="voiceEnabled"
                      size="icon-xs"
                      aria-label="Voice Mode"
                      @click="() => voiceEnabled = !voiceEnabled"
                    >
                      <AudioLinesIcon />
                    </InputGroupButton>
                  </TooltipTrigger>
                  <TooltipContent>Voice Mode</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </InputGroupAddon>
          </InputGroup>
        </ButtonGroup>
      </ButtonGroup>`,
  }),
};

/**
 * Create a split button group with a `DropdownMenu` component.
 */
export const DropdownMenuExample: Story = {
  name: 'Dropdown Menu',
  render: () => ({
    components: {
      AlertTriangleIcon,
      CheckIcon,
      ChevronDownIcon,
      CopyIcon,
      ShareIcon,
      TrashIcon,
      UserRoundXIcon,
      VolumeOffIcon,
      Button,
      ButtonGroup,
      DropdownMenu,
      DropdownMenuContent,
      DropdownMenuGroup,
      DropdownMenuItem,
      DropdownMenuSeparator,
      DropdownMenuTrigger,
    },
    template: `
      <ButtonGroup>
        <Button variant="outline">
          Follow
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <Button variant="outline" size="icon">
              <ChevronDownIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" class="[--radius:1rem]">
            <DropdownMenuGroup>
              <DropdownMenuItem>
                <VolumeOffIcon />
                Mute Conversation
              </DropdownMenuItem>
              <DropdownMenuItem>
                <CheckIcon />
                Mark as Read
              </DropdownMenuItem>
              <DropdownMenuItem>
                <AlertTriangleIcon />
                Report Conversation
              </DropdownMenuItem>
              <DropdownMenuItem>
                <UserRoundXIcon />
                Block User
              </DropdownMenuItem>
              <DropdownMenuItem>
                <ShareIcon />
                Share Conversation
              </DropdownMenuItem>
              <DropdownMenuItem>
                <CopyIcon />
                Copy Conversation
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem variant="destructive">
                <TrashIcon />
                Delete Conversation
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </ButtonGroup>`,
  }),
};

/**
 * Pair with a `Select` component.
 */
export const SelectExample: Story = {
  name: 'Select',
  render: () => ({
    components: {
      ArrowRightIcon,
      Button,
      ButtonGroup,
      Input,
      Select,
      SelectContent,
      SelectItem,
      SelectTrigger,
    },
    setup() {
      const currency = ref('$');

      return { currency };
    },
    template: `
      <ButtonGroup>
        <ButtonGroup>
          <Select v-model="currency">
            <SelectTrigger class="font-mono w-14">
              {{ currency }}
            </SelectTrigger>
            <SelectContent class="min-w-24">
              <SelectItem value="$">
                $
                <span class="text-muted-foreground">US Dollar</span>
              </SelectItem>
              <SelectItem value="€">
                €
                <span class="text-muted-foreground">Euro</span>
              </SelectItem>
              <SelectItem value="£">
                £
                <span class="text-muted-foreground">British Pound</span>
              </SelectItem>
            </SelectContent>
          </Select>
          <Input placeholder="10.00" pattern="[0-9]*" />
        </ButtonGroup>
        <ButtonGroup>
          <Button aria-label="Send" size="icon" variant="outline">
            <ArrowRightIcon />
          </Button>
        </ButtonGroup>
      </ButtonGroup>`,
  }),
};

/**
 * Use with a `Popover` component.
 */
export const PopoverExample: Story = {
  name: 'Popover',
  render: () => ({
    components: {
      BotIcon,
      ChevronDownIcon,
      Button,
      ButtonGroup,
      Popover,
      PopoverContent,
      PopoverTrigger,
      Separator,
      Textarea,
    },
    template: `
      <ButtonGroup>
        <Button variant="outline">
          <BotIcon /> Copilot
        </Button>
        <Popover>
          <PopoverTrigger as-child>
            <Button variant="outline" size="icon" aria-label="Open Popover">
              <ChevronDownIcon />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" class="p-0 text-sm rounded-xl">
            <div class="px-4 py-3">
              <div class="text-sm font-medium">
                Agent Tasks
              </div>
            </div>
            <Separator />
            <div class="p-4 text-sm *:[p:not(:last-child)]:mb-2">
              <Textarea
                placeholder="Describe your task in natural language."
                class="mb-4 resize-none"
              />
              <p class="font-medium">
                Start a new task with Copilot
              </p>
              <p class="text-muted-foreground">
                Describe your task in natural language. Copilot will work in the
                background and open a pull request for your review.
              </p>
            </div>
          </PopoverContent>
        </Popover>
      </ButtonGroup>`,
  }),
};

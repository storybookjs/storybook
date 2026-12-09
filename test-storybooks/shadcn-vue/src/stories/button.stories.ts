import type { Meta, StoryObj } from '@storybook/vue3-vite';
import {
  ArchiveIcon,
  ArrowLeftIcon,
  ArrowUpIcon,
  ArrowUpRightIcon,
  CalendarPlusIcon,
  CircleFadingArrowUpIcon,
  ClockIcon,
  GitBranchIcon,
  ListFilterPlusIcon,
  MailCheckIcon,
  MoreHorizontalIcon,
  TagIcon,
  Trash2Icon,
} from '@lucide/vue';
import { ref } from 'vue';
import { Button } from '@/components/ui/button';
import { ButtonGroup } from '@/components/ui/button-group';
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
import { Spinner } from '@/components/ui/spinner';

/** Displays a button or a component that looks like a button. */
const meta = {
  title: 'Components/Button',
  component: Button,
} satisfies Meta<typeof Button>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: { ArrowUpIcon, Button },
    template: `
      <div class="flex flex-wrap items-center gap-2 md:flex-row">
        <Button variant="outline">
          Button
        </Button>
        <Button variant="outline" size="icon" aria-label="Submit">
          <ArrowUpIcon />
        </Button>
      </div>`,
  }),
};

export const Size: Story = {
  render: () => ({
    components: { ArrowUpRightIcon, Button },
    template: `
      <div class="flex flex-col items-start gap-8 sm:flex-row">
        <div class="flex items-start gap-2">
          <Button size="sm" variant="outline">
            Small
          </Button>
          <Button size="icon-sm" aria-label="Submit" variant="outline">
            <ArrowUpRightIcon />
          </Button>
        </div>
        <div class="flex items-start gap-2">
          <Button variant="outline">
            Default
          </Button>
          <Button size="icon" aria-label="Submit" variant="outline">
            <ArrowUpRightIcon />
          </Button>
        </div>
        <div class="flex items-start gap-2">
          <Button variant="outline" size="lg">
            Large
          </Button>
          <Button size="icon-lg" aria-label="Submit" variant="outline">
            <ArrowUpRightIcon />
          </Button>
        </div>
      </div>`,
  }),
};

export const Default: Story = {
  render: () => ({
    components: { Button },
    template: `
      <Button>
        Default
      </Button>`,
  }),
};

export const Outline: Story = {
  render: () => ({
    components: { Button },
    template: `
      <Button variant="outline">
        Outline
      </Button>`,
  }),
};

export const Secondary: Story = {
  render: () => ({
    components: { Button },
    template: `
      <Button variant="secondary">
        Secondary
      </Button>`,
  }),
};

export const Ghost: Story = {
  render: () => ({
    components: { Button },
    template: `
      <Button variant="ghost">
        Ghost
      </Button>`,
  }),
};

export const Destructive: Story = {
  render: () => ({
    components: { Button },
    template: `
      <Button variant="destructive">
        Destructive
      </Button>`,
  }),
};

export const Link: Story = {
  render: () => ({
    components: { Button },
    template: `
      <Button variant="link">
        Link
      </Button>`,
  }),
};

/**
 * ```vue showLineNumbers
 * <template>
 *   <Button variant="outline" size="icon" aria-label="Submit">
 *     <CircleFadingArrowUpIcon />
 *   </Button>
 * </template>
 * ```
 */
export const Icon: Story = {
  render: () => ({
    components: { CircleFadingArrowUpIcon, Button },
    template: `
      <Button variant="outline" size="icon">
        <CircleFadingArrowUpIcon />
      </Button>`,
  }),
};

/**
 * The spacing between the icon and the text is automatically adjusted based on the size of the button. You do not need any margin on the icon.
 */
export const WithIcon: Story = {
  render: () => ({
    components: { GitBranchIcon, Button },
    template: `
      <Button variant="outline" size="sm">
        <GitBranchIcon />
        New Branch
      </Button>`,
  }),
};

/**
 * Use the `rounded-full` class to make the button rounded.
 */
export const Rounded: Story = {
  render: () => ({
    components: { ArrowUpIcon, Button },
    template: `
      <div class="flex flex-col gap-8">
        <Button variant="outline" size="icon" class="rounded-full">
          <ArrowUpIcon />
        </Button>
      </div>`,
  }),
};

export const SpinnerExample: Story = {
  name: 'Spinner',
  render: () => ({
    components: { Button, Spinner },
    template: `
      <Button size="sm" variant="outline" disabled>
        <Spinner class="animate-spin" />
        Submit
      </Button>`,
  }),
};

/**
 * To create a button group, use the `ButtonGroup` component. See the [Button Group](/docs/components/button-group) documentation for more details.
 */
export const ButtonGroupExample: Story = {
  name: 'Button Group',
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

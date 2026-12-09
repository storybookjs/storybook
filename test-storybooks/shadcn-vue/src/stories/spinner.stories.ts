import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { ArrowUpIcon, LoaderIcon } from '@lucide/vue';
import { cn } from 'cn';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupTextarea,
} from '@/components/ui/input-group';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item';
import { Progress } from '@/components/ui/progress';
import { Spinner } from '@/components/ui/spinner';

/** An indicator that can be used to show a loading state. */
const meta = {
  title: 'Components/Spinner',
  component: Spinner,
} satisfies Meta<typeof Spinner>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: { Button, Spinner },
    template: `
      <Button disabled>
        <Spinner />
        Processing Payment
      </Button>`,
  }),
};

/**
 * You can replace the default spinner icon with any other icon by editing the `Spinner` component.
 */
export const Customization: Story = {
  render: () => ({
    components: { LoaderIcon },
    setup(props: { class?: HTMLAttributes['class'] }) {
      return { props, cn };
    },
    template: `
      <LoaderIcon
        role="status"
        aria-label="Loading"
        :class="cn('size-4 animate-spin', props.class)"
      />`,
  }),
};

/**
 * Use the `size-*` utility class to change the size of the spinner.
 */
export const Size: Story = {
  render: () => ({
    components: { Spinner },
    template: `
      <div class="flex items-center gap-6">
        <Spinner class="size-3" />
        <Spinner class="size-4" />
        <Spinner class="size-6" />
        <Spinner class="size-8" />
      </div>`,
  }),
};

/**
 * Use the `text-*` utility class to change the color of the spinner.
 */
export const Color: Story = {
  render: () => ({
    components: { Spinner },
    template: `
      <div class="flex items-center gap-6">
        <Spinner class="size-6 text-red-500" />
        <Spinner class="size-6 text-green-500" />
        <Spinner class="size-6 text-blue-500" />
        <Spinner class="size-6 text-yellow-500" />
        <Spinner class="size-6 text-purple-500" />
      </div>`,
  }),
};

/**
 * Add a spinner to a button to indicate a loading state. The `<Button />` will handle the spacing between the spinner and the text.
 */
export const ButtonExample: Story = {
  name: 'Button',
  render: () => ({
    components: { Button, Spinner },
    template: `
      <div class="flex flex-col items-center gap-4">
        <Button disabled size="sm">
          <Spinner />
          Loading...
        </Button>
        <Button variant="outline" disabled size="sm">
          <Spinner />
          Please wait
        </Button>
        <Button variant="secondary" disabled size="sm">
          <Spinner />
          Processing
        </Button>
      </div>`,
  }),
};

/**
 * You can also use a spinner inside a badge.
 */
export const BadgeExample: Story = {
  name: 'Badge',
  render: () => ({
    components: { Badge, Spinner },
    template: `
      <div class="flex items-center gap-4 [--radius:1.2rem]">
        <Badge>
          <Spinner />
          Syncing
        </Badge>
        <Badge variant="secondary">
          <Spinner />
          Updating
        </Badge>
        <Badge variant="outline">
          <Spinner />
          Processing
        </Badge>
      </div>`,
  }),
};

/**
 * Input Group can have spinners inside `<InputGroupAddon>`.
 */
export const InputGroupExample: Story = {
  name: 'Input Group',
  render: () => ({
    components: {
      ArrowUpIcon,
      InputGroup,
      InputGroupAddon,
      InputGroupButton,
      InputGroupInput,
      InputGroupTextarea,
      Spinner,
    },
    template: `
      <div class="flex w-full max-w-md flex-col gap-4">
        <InputGroup>
          <InputGroupInput placeholder="Send a message..." disabled />
          <InputGroupAddon align="inline-end">
            <Spinner />
          </InputGroupAddon>
        </InputGroup>
        <InputGroup>
          <InputGroupTextarea placeholder="Send a message..." disabled />
          <InputGroupAddon align="block-end">
            <Spinner /> Validating...
            <InputGroupButton class="ml-auto" variant="default">
              <ArrowUpIcon />
              <span class="sr-only">Send</span>
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </div>`,
  }),
};

/**
 * You can place a spinner inside an empty state.
 */
export const EmptyExample: Story = {
  name: 'Empty',
  render: () => ({
    components: {
      Button,
      Empty,
      EmptyContent,
      EmptyDescription,
      EmptyHeader,
      EmptyMedia,
      EmptyTitle,
      Spinner,
    },
    template: `
      <Empty class="w-full">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Spinner />
          </EmptyMedia>
          <EmptyTitle>Processing your request</EmptyTitle>
          <EmptyDescription>
            Please wait while we process your request. Do not refresh the page.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" size="sm">
            Cancel
          </Button>
        </EmptyContent>
      </Empty>`,
  }),
};

/**
 * Use the spinner inside `<ItemMedia>` to indicate a loading state.
 */
export const ItemExample: Story = {
  name: 'Item',
  render: () => ({
    components: {
      Button,
      Item,
      ItemActions,
      ItemContent,
      ItemDescription,
      ItemFooter,
      ItemMedia,
      ItemTitle,
      Progress,
      Spinner,
    },
    template: `
      <div class="flex w-full max-w-md flex-col gap-4 [--radius:1rem]">
        <Item variant="outline">
          <ItemMedia variant="icon">
            <Spinner />
          </ItemMedia>
          <ItemContent>
            <ItemTitle>Downloading...</ItemTitle>
            <ItemDescription>129 MB / 1000 MB</ItemDescription>
          </ItemContent>
          <ItemActions class="hidden sm:flex">
            <Button variant="outline" size="sm">
              Cancel
            </Button>
          </ItemActions>
          <ItemFooter>
            <Progress :model-value="75" />
          </ItemFooter>
        </Item>
      </div>`,
  }),
};

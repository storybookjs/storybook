import type { Meta, StoryObj } from '@storybook/vue3-vite';
import {
  BadgeCheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  Plus,
  ShieldAlertIcon,
} from '@lucide/vue';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemHeader,
  ItemMedia,
  ItemSeparator,
  ItemTitle,
} from '@/components/ui/item';

/**
 * A versatile component that you can use to display any content.
 *
 * The `Item` component is a straightforward flex container that can house nearly any type of content. Use it to display a title, description, and actions. Group it with the `ItemGroup` component to create a list of items.
 *
 * You can pretty much achieve the same result with the `div` element and some classes, but I've built this so many times that I decided to create a component for it. Now I use it all the time.
 */
const meta = {
  title: 'Components/Item',
  component: Item,
} satisfies Meta<typeof Item>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: {
      BadgeCheckIcon,
      ChevronRightIcon,
      Button,
      Item,
      ItemActions,
      ItemContent,
      ItemDescription,
      ItemMedia,
      ItemTitle,
    },
    template: `
      <div class="flex w-full max-w-md flex-col gap-6">
        <Item variant="outline">
          <ItemContent>
            <ItemTitle>Basic Item</ItemTitle>
            <ItemDescription>
              A simple item with title and description.
            </ItemDescription>
          </ItemContent>
          <ItemActions>
            <Button variant="outline" size="sm">
              Action
            </Button>
          </ItemActions>
        </Item>
        <Item variant="outline" size="sm" as-child>
          <a href="#">
            <ItemMedia>
              <BadgeCheckIcon class="size-5" />
            </ItemMedia>
            <ItemContent>
              <ItemTitle>Your profile has been verified.</ItemTitle>
            </ItemContent>
            <ItemActions>
              <ChevronRightIcon class="size-4" />
            </ItemActions>
          </a>
        </Item>
      </div>`,
  }),
};

export const Variants: Story = {
  render: () => ({
    components: { Button, Item, ItemActions, ItemContent, ItemDescription, ItemTitle },
    template: `
      <div class="flex flex-col gap-6">
        <Item>
          <ItemContent>
            <ItemTitle>Default Variant</ItemTitle>
            <ItemDescription>
              Standard styling with subtle background and borders.
            </ItemDescription>
          </ItemContent>
          <ItemActions>
            <Button variant="outline" size="sm">
              Open
            </Button>
          </ItemActions>
        </Item>
        <Item variant="outline">
          <ItemContent>
            <ItemTitle>Outline Variant</ItemTitle>
            <ItemDescription>
              Outlined style with clear borders and transparent background.
            </ItemDescription>
          </ItemContent>
          <ItemActions>
            <Button variant="outline" size="sm">
              Open
            </Button>
          </ItemActions>
        </Item>
        <Item variant="muted">
          <ItemContent>
            <ItemTitle>Muted Variant</ItemTitle>
            <ItemDescription>
              Subdued appearance with muted colors for secondary content.
            </ItemDescription>
          </ItemContent>
          <ItemActions>
            <Button variant="outline" size="sm">
              Open
            </Button>
          </ItemActions>
        </Item>
      </div>`,
  }),
};

/**
 * The `Item` component has different sizes for different use cases. For example, you can use the `sm` size for a compact item or the `default` size for a standard item.
 */
export const Size: Story = {
  render: () => ({
    components: {
      BadgeCheckIcon,
      ChevronRightIcon,
      Button,
      Item,
      ItemActions,
      ItemContent,
      ItemDescription,
      ItemMedia,
      ItemTitle,
    },
    template: `
      <div class="flex w-full max-w-md flex-col gap-6">
        <Item variant="outline">
          <ItemContent>
            <ItemTitle>Basic Item</ItemTitle>
            <ItemDescription>
              A simple item with title and description.
            </ItemDescription>
          </ItemContent>
          <ItemActions>
            <Button variant="outline" size="sm">
              Action
            </Button>
          </ItemActions>
        </Item>
        <Item variant="outline" size="sm" as-child>
          <a href="#">
            <ItemMedia>
              <BadgeCheckIcon class="size-5" />
            </ItemMedia>
            <ItemContent>
              <ItemTitle>Your profile has been verified.</ItemTitle>
            </ItemContent>
            <ItemActions>
              <ChevronRightIcon class="size-4" />
            </ItemActions>
          </a>
        </Item>
      </div>`,
  }),
};

export const Icon: Story = {
  render: () => ({
    components: {
      ShieldAlertIcon,
      Button,
      Item,
      ItemActions,
      ItemContent,
      ItemDescription,
      ItemMedia,
      ItemTitle,
    },
    template: `
      <div class="flex w-full max-w-lg flex-col gap-6">
        <Item variant="outline">
          <ItemMedia variant="icon">
            <ShieldAlertIcon />
          </ItemMedia>
          <ItemContent>
            <ItemTitle>Security Alert</ItemTitle>
            <ItemDescription>
              New login detected from unknown device.
            </ItemDescription>
          </ItemContent>
          <ItemActions>
            <Button size="sm" variant="outline">
              Review
            </Button>
          </ItemActions>
        </Item>
      </div>`,
  }),
};

export const AvatarExample: Story = {
  name: 'Avatar',
  render: () => ({
    components: {
      Plus,
      Avatar,
      AvatarFallback,
      AvatarImage,
      Button,
      Item,
      ItemActions,
      ItemContent,
      ItemDescription,
      ItemMedia,
      ItemTitle,
    },
    template: `
      <div class="flex w-full max-w-lg flex-col gap-6">
        <Item variant="outline">
          <ItemMedia>
            <Avatar class="size-10">
              <AvatarImage src="https://github.com/evilrabbit.png" />
              <AvatarFallback>ER</AvatarFallback>
            </Avatar>
          </ItemMedia>
          <ItemContent>
            <ItemTitle>Evil Rabbit</ItemTitle>
            <ItemDescription>Last seen 5 months ago</ItemDescription>
          </ItemContent>
          <ItemActions>
            <Button
              size="icon-sm"
              variant="outline"
              class="rounded-full"
              aria-label="Invite"
            >
              <Plus />
            </Button>
          </ItemActions>
        </Item>
        <Item variant="outline">
          <ItemMedia>
            <div class="*:data-[slot=avatar]:ring-background flex -space-x-2 *:data-[slot=avatar]:ring-2 *:data-[slot=avatar]:grayscale">
              <Avatar class="hidden sm:flex">
                <AvatarImage src="https://github.com/shadcn.png" alt="@shadcn" />
                <AvatarFallback>CN</AvatarFallback>
              </Avatar>
              <Avatar class="hidden sm:flex">
                <AvatarImage
                  src="https://github.com/maxleiter.png"
                  alt="@maxleiter"
                />
                <AvatarFallback>LR</AvatarFallback>
              </Avatar>
              <Avatar>
                <AvatarImage
                  src="https://github.com/evilrabbit.png"
                  alt="@evilrabbit"
                />
                <AvatarFallback>ER</AvatarFallback>
              </Avatar>
            </div>
          </ItemMedia>
          <ItemContent>
            <ItemTitle>No Team Members</ItemTitle>
            <ItemDescription>
              Invite your team to collaborate on this project.
            </ItemDescription>
          </ItemContent>
          <ItemActions>
            <Button size="sm" variant="outline">
              Invite
            </Button>
          </ItemActions>
        </Item>
      </div>`,
  }),
};

export const Image: Story = {
  render: () => ({
    components: { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle },
    template: `
      <div class="flex w-full max-w-md flex-col gap-6">
        <ItemGroup class="gap-4">
          <Item
            variant="outline"
            as-child
            role="listitem"
          >
            <a href="#">
              <ItemMedia variant="image">
                <img
                  src="https://avatar.vercel.sh/Midnight City Lights"
                  alt="Midnight City Lights"
                  width="32"
                  height="32"
                  class="object-cover grayscale"
                >
              </ItemMedia>
              <ItemContent>
                <ItemTitle class="line-clamp-1">
                  Midnight City Lights - <span class="text-muted-foreground">Electric Nights</span>
                </ItemTitle>
                <ItemDescription>Neon Dreams</ItemDescription>
              </ItemContent>
              <ItemContent class="flex-none text-center">
                <ItemDescription>3:45</ItemDescription>
              </ItemContent>
            </a>
          </Item>
          <Item
            variant="outline"
            as-child
            role="listitem"
          >
            <a href="#">
              <ItemMedia variant="image">
                <img
                  src="https://avatar.vercel.sh/Coffee Shop Conversations"
                  alt="Coffee Shop Conversations"
                  width="32"
                  height="32"
                  class="object-cover grayscale"
                >
              </ItemMedia>
              <ItemContent>
                <ItemTitle class="line-clamp-1">
                  Coffee Shop Conversations - <span class="text-muted-foreground">Urban Stories</span>
                </ItemTitle>
                <ItemDescription>The Morning Brew</ItemDescription>
              </ItemContent>
              <ItemContent class="flex-none text-center">
                <ItemDescription>4:05</ItemDescription>
              </ItemContent>
            </a>
          </Item>
          <Item
            variant="outline"
            as-child
            role="listitem"
          >
            <a href="#">
              <ItemMedia variant="image">
                <img
                  src="https://avatar.vercel.sh/Digital Rain"
                  alt="Digital Rain"
                  width="32"
                  height="32"
                  class="object-cover grayscale"
                >
              </ItemMedia>
              <ItemContent>
                <ItemTitle class="line-clamp-1">
                  Digital Rain - <span class="text-muted-foreground">Binary Beats</span>
                </ItemTitle>
                <ItemDescription>Cyber Symphony</ItemDescription>
              </ItemContent>
              <ItemContent class="flex-none text-center">
                <ItemDescription>3:30</ItemDescription>
              </ItemContent>
            </a>
          </Item>
        </ItemGroup>
      </div>`,
  }),
};

export const Group: Story = {
  render: () => ({
    components: {
      Plus,
      Avatar,
      AvatarFallback,
      AvatarImage,
      Button,
      Item,
      ItemActions,
      ItemContent,
      ItemDescription,
      ItemGroup,
      ItemMedia,
      ItemSeparator,
      ItemTitle,
    },
    template: `
      <div class="flex w-full max-w-md flex-col gap-6">
        <ItemGroup>
          <Item>
            <ItemMedia>
              <Avatar>
                <AvatarImage src="https://github.com/shadcn.png" class="grayscale" />
                <AvatarFallback>s</AvatarFallback>
              </Avatar>
            </ItemMedia>
            <ItemContent class="gap-1">
              <ItemTitle>shadcn</ItemTitle>
              <ItemDescription>shadcn@vercel.com</ItemDescription>
            </ItemContent>
            <ItemActions>
              <Button variant="ghost" size="icon" class="rounded-full">
                <Plus />
              </Button>
            </ItemActions>
          </Item>
          <ItemSeparator />
          <Item>
            <ItemMedia>
              <Avatar>
                <AvatarImage src="https://github.com/maxleiter.png" class="grayscale" />
                <AvatarFallback>m</AvatarFallback>
              </Avatar>
            </ItemMedia>
            <ItemContent class="gap-1">
              <ItemTitle>maxleiter</ItemTitle>
              <ItemDescription>maxleiter@vercel.com</ItemDescription>
            </ItemContent>
            <ItemActions>
              <Button variant="ghost" size="icon" class="rounded-full">
                <Plus />
              </Button>
            </ItemActions>
          </Item>
          <ItemSeparator />
          <Item>
            <ItemMedia>
              <Avatar>
                <AvatarImage src="https://github.com/evilrabbit.png" class="grayscale" />
                <AvatarFallback>e</AvatarFallback>
              </Avatar>
            </ItemMedia>
            <ItemContent class="gap-1">
              <ItemTitle>evilrabbit</ItemTitle>
              <ItemDescription>evilrabbit@vercel.com</ItemDescription>
            </ItemContent>
            <ItemActions>
              <Button variant="ghost" size="icon" class="rounded-full">
                <Plus />
              </Button>
            </ItemActions>
          </Item>
        </ItemGroup>
      </div>`,
  }),
};

export const Header: Story = {
  render: () => ({
    components: { Item, ItemContent, ItemDescription, ItemGroup, ItemHeader, ItemTitle },
    template: `
      <div class="flex w-full max-w-xl flex-col gap-6">
        <ItemGroup class="grid grid-cols-3 gap-4">
          <Item
            variant="outline"
            as-child
            role="listitem"
          >
            <a href="#">
              <ItemHeader>
                <img
                  src="https://images.unsplash.com/photo-1650804068570-7fb2e3dbf888?q=80&w=640&auto=format&fit=crop"
                  alt="v0-1.5-sm"
                  width="128"
                  height="128"
                  class="aspect-square w-full rounded-sm object-cover grayscale"
                >
              </ItemHeader>
              <ItemContent>
                <ItemTitle>v0-1.5-sm</ItemTitle>
                <ItemDescription>Everyday tasks and UI generation.</ItemDescription>
              </ItemContent>
            </a>
          </Item>
          <Item
            variant="outline"
            as-child
            role="listitem"
          >
            <a href="#">
              <ItemHeader>
                <img
                  src="https://images.unsplash.com/photo-1610280777472-54133d004c8c?q=80&w=640&auto=format&fit=crop"
                  alt="v0-1.5-lg"
                  width="128"
                  height="128"
                  class="aspect-square w-full rounded-sm object-cover grayscale"
                >
              </ItemHeader>
              <ItemContent>
                <ItemTitle>v0-1.5-lg</ItemTitle>
                <ItemDescription>Advanced thinking or reasoning.</ItemDescription>
              </ItemContent>
            </a>
          </Item>
          <Item
            variant="outline"
            as-child
            role="listitem"
          >
            <a href="#">
              <ItemHeader>
                <img
                  src="https://images.unsplash.com/photo-1602146057681-08560aee8cde?q=80&w=640&auto=format&fit=crop"
                  alt="v0-2.0-mini"
                  width="128"
                  height="128"
                  class="aspect-square w-full rounded-sm object-cover grayscale"
                >
              </ItemHeader>
              <ItemContent>
                <ItemTitle>v0-2.0-mini</ItemTitle>
                <ItemDescription>Open Source model for everyone.</ItemDescription>
              </ItemContent>
            </a>
          </Item>
        </ItemGroup>
      </div>`,
  }),
};

/**
 * To render an item as a link, use the `as-child` prop. The hover and focus states will be applied to the anchor element.
 */
export const Link: Story = {
  render: () => ({
    components: {
      ChevronRightIcon,
      ExternalLinkIcon,
      Item,
      ItemActions,
      ItemContent,
      ItemDescription,
      ItemTitle,
    },
    template: `
      <div class="flex w-full max-w-md flex-col gap-4">
        <Item as-child>
          <a href="#">
            <ItemContent>
              <ItemTitle>Visit our documentation</ItemTitle>
              <ItemDescription>
                Learn how to get started with our components.
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              <ChevronRightIcon class="size-4" />
            </ItemActions>
          </a>
        </Item>
        <Item variant="outline" as-child>
          <a href="#" target="_blank" rel="noopener noreferrer">
            <ItemContent>
              <ItemTitle>External resource</ItemTitle>
              <ItemDescription>
                Opens in a new tab with security attributes.
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              <ExternalLinkIcon class="size-4" />
            </ItemActions>
          </a>
        </Item>
      </div>`,
  }),
};

export const Dropdown: Story = {
  render: () => ({
    components: {
      ChevronDownIcon,
      Avatar,
      AvatarFallback,
      AvatarImage,
      Button,
      DropdownMenu,
      DropdownMenuContent,
      DropdownMenuItem,
      DropdownMenuTrigger,
      Item,
      ItemContent,
      ItemDescription,
      ItemMedia,
      ItemTitle,
    },
    template: `
      <div class="flex min-h-64 w-full max-w-md flex-col items-center gap-6">
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <Button variant="outline" size="sm" class="w-fit">
              Select <ChevronDownIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent class="w-72 [--radius:0.65rem]" align="end">
            <DropdownMenuItem class="p-0">
              <Item size="sm" class="w-full p-2">
                <ItemMedia>
                  <Avatar class="size-8">
                    <AvatarImage src="https://github.com/shadcn.png" class="grayscale" />
                    <AvatarFallback>s</AvatarFallback>
                  </Avatar>
                </ItemMedia>
                <ItemContent class="gap-0.5">
                  <ItemTitle>shadcn</ItemTitle>
                  <ItemDescription>shadcn@vercel.com</ItemDescription>
                </ItemContent>
              </Item>
            </DropdownMenuItem>
            <DropdownMenuItem class="p-0">
              <Item size="sm" class="w-full p-2">
                <ItemMedia>
                  <Avatar class="size-8">
                    <AvatarImage src="https://github.com/maxleiter.png" class="grayscale" />
                    <AvatarFallback>m</AvatarFallback>
                  </Avatar>
                </ItemMedia>
                <ItemContent class="gap-0.5">
                  <ItemTitle>maxleiter</ItemTitle>
                  <ItemDescription>maxleiter@vercel.com</ItemDescription>
                </ItemContent>
              </Item>
            </DropdownMenuItem>
            <DropdownMenuItem class="p-0">
              <Item size="sm" class="w-full p-2">
                <ItemMedia>
                  <Avatar class="size-8">
                    <AvatarImage src="https://github.com/evilrabbit.png" class="grayscale" />
                    <AvatarFallback>e</AvatarFallback>
                  </Avatar>
                </ItemMedia>
                <ItemContent class="gap-0.5">
                  <ItemTitle>evilrabbit</ItemTitle>
                  <ItemDescription>evilrabbit@vercel.com</ItemDescription>
                </ItemContent>
              </Item>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>`,
  }),
};

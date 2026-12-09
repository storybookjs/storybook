import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemHeader,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import {
  BadgeCheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  InboxIcon,
  Plus,
  PlusIcon,
  ShieldAlertIcon,
} from "lucide-react"
import Image from "next/image"

import preview from "#.storybook/preview"

/**
 * A versatile component for displaying content with media, title, description, and actions.
 *
 * The `Item` component is a straightforward flex container that can house nearly any type of content. Use it to display a title, description, and actions. Group it with the `ItemGroup` component to create a list of items.
 */
const meta = preview.meta({ title: "Components/Item", component: Item })

export const Demo = meta.story(() => (
  <div className="flex w-full max-w-md flex-col gap-6">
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
    <Item variant="outline" size="sm" render={<a href="#" />}>
      <ItemMedia>
        <BadgeCheckIcon className="size-5" />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>Your profile has been verified.</ItemTitle>
      </ItemContent>
      <ItemActions>
        <ChevronRightIcon className="size-4" />
      </ItemActions>
    </Item>
  </div>
))

/** Use the `variant` prop to change the visual style of the item. */
export const Variant = meta.story(() => (
  <div className="flex w-full max-w-md flex-col gap-6">
    <Item>
      <ItemMedia variant="icon">
        <InboxIcon />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>Default Variant</ItemTitle>
        <ItemDescription>
          Transparent background with no border.
        </ItemDescription>
      </ItemContent>
    </Item>
    <Item variant="outline">
      <ItemMedia variant="icon">
        <InboxIcon />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>Outline Variant</ItemTitle>
        <ItemDescription>Outlined style with a visible border.</ItemDescription>
      </ItemContent>
    </Item>
    <Item variant="muted">
      <ItemMedia variant="icon">
        <InboxIcon />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>Muted Variant</ItemTitle>
        <ItemDescription>
          Muted background for secondary content.
        </ItemDescription>
      </ItemContent>
    </Item>
  </div>
))

/** Use the `size` prop to change the size of the item. Available sizes are `default`, `sm`, and `xs`. */
export const Size = meta.story(() => (
  <div className="flex w-full max-w-md flex-col gap-6">
    <Item variant="outline">
      <ItemMedia variant="icon">
        <InboxIcon />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>Default Size</ItemTitle>
        <ItemDescription>The standard size for most use cases.</ItemDescription>
      </ItemContent>
    </Item>
    <Item variant="outline" size="sm">
      <ItemMedia variant="icon">
        <InboxIcon />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>Small Size</ItemTitle>
        <ItemDescription>A compact size for dense layouts.</ItemDescription>
      </ItemContent>
    </Item>
    <Item variant="outline" size="xs">
      <ItemMedia variant="icon">
        <InboxIcon />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>Extra Small Size</ItemTitle>
        <ItemDescription>The most compact size available.</ItemDescription>
      </ItemContent>
    </Item>
  </div>
))

/** Use `ItemMedia` with `variant="icon"` to display an icon. */
export const Icon = meta.story(() => (
  <div className="flex w-full max-w-lg flex-col gap-6">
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
  </div>
))

/** You can use `ItemMedia` with `variant="avatar"` to display an avatar. */
export const ItemAvatar = meta.story(() => (
  <div className="flex w-full max-w-lg flex-col gap-6">
    <Item variant="outline">
      <ItemMedia>
        <Avatar className="size-10">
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
          className="rounded-full"
          aria-label="Invite"
        >
          <Plus />
        </Button>
      </ItemActions>
    </Item>
    <Item variant="outline">
      <ItemMedia>
        <div className="flex -space-x-2 *:data-[slot=avatar]:ring-2 *:data-[slot=avatar]:ring-background *:data-[slot=avatar]:grayscale">
          <Avatar className="hidden sm:flex">
            <AvatarImage src="https://github.com/shadcn.png" alt="@shadcn" />
            <AvatarFallback>CN</AvatarFallback>
          </Avatar>
          <Avatar className="hidden sm:flex">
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
  </div>
))

/** Use `ItemMedia` with `variant="image"` to display an image. */
export const ItemImage = meta.story(() => (
  <div className="flex w-full max-w-md flex-col gap-6">
    <ItemGroup className="gap-4">
      <Item variant="outline" render={<a href="#" />} role="listitem">
        <ItemMedia variant="image">
          <Image
            src="https://avatar.vercel.sh/Midnight City Lights"
            alt="Midnight City Lights"
            width={32}
            height={32}
            className="object-cover grayscale"
          />
        </ItemMedia>
        <ItemContent>
          <ItemTitle className="line-clamp-1">
            Midnight City Lights -{" "}
            <span className="text-muted-foreground">Electric Nights</span>
          </ItemTitle>
          <ItemDescription>Neon Dreams</ItemDescription>
        </ItemContent>
        <ItemContent className="flex-none text-center">
          <ItemDescription>3:45</ItemDescription>
        </ItemContent>
      </Item>
      <Item variant="outline" render={<a href="#" />} role="listitem">
        <ItemMedia variant="image">
          <Image
            src="https://avatar.vercel.sh/Coffee Shop Conversations"
            alt="Coffee Shop Conversations"
            width={32}
            height={32}
            className="object-cover grayscale"
          />
        </ItemMedia>
        <ItemContent>
          <ItemTitle className="line-clamp-1">
            Coffee Shop Conversations -{" "}
            <span className="text-muted-foreground">Urban Stories</span>
          </ItemTitle>
          <ItemDescription>The Morning Brew</ItemDescription>
        </ItemContent>
        <ItemContent className="flex-none text-center">
          <ItemDescription>4:05</ItemDescription>
        </ItemContent>
      </Item>
      <Item variant="outline" render={<a href="#" />} role="listitem">
        <ItemMedia variant="image">
          <Image
            src="https://avatar.vercel.sh/Digital Rain"
            alt="Digital Rain"
            width={32}
            height={32}
            className="object-cover grayscale"
          />
        </ItemMedia>
        <ItemContent>
          <ItemTitle className="line-clamp-1">
            Digital Rain -{" "}
            <span className="text-muted-foreground">Binary Beats</span>
          </ItemTitle>
          <ItemDescription>Cyber Symphony</ItemDescription>
        </ItemContent>
        <ItemContent className="flex-none text-center">
          <ItemDescription>3:30</ItemDescription>
        </ItemContent>
      </Item>
    </ItemGroup>
  </div>
))

/** Use `ItemGroup` to group related items together. */
export const Group = meta.story(() => (
  <ItemGroup className="max-w-sm">
    <Item variant="outline">
      <ItemMedia>
        <Avatar>
          <AvatarImage
            src="https://github.com/shadcn.png"
            className="grayscale"
          />
          <AvatarFallback>s</AvatarFallback>
        </Avatar>
      </ItemMedia>
      <ItemContent className="gap-1">
        <ItemTitle>shadcn</ItemTitle>
        <ItemDescription>shadcn@vercel.com</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Button variant="ghost" size="icon" className="rounded-full">
          <PlusIcon />
        </Button>
      </ItemActions>
    </Item>
    <Item variant="outline">
      <ItemMedia>
        <Avatar>
          <AvatarImage
            src="https://github.com/maxleiter.png"
            className="grayscale"
          />
          <AvatarFallback>m</AvatarFallback>
        </Avatar>
      </ItemMedia>
      <ItemContent className="gap-1">
        <ItemTitle>maxleiter</ItemTitle>
        <ItemDescription>maxleiter@vercel.com</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Button variant="ghost" size="icon" className="rounded-full">
          <PlusIcon />
        </Button>
      </ItemActions>
    </Item>
    <Item variant="outline">
      <ItemMedia>
        <Avatar>
          <AvatarImage
            src="https://github.com/evilrabbit.png"
            className="grayscale"
          />
          <AvatarFallback>e</AvatarFallback>
        </Avatar>
      </ItemMedia>
      <ItemContent className="gap-1">
        <ItemTitle>evilrabbit</ItemTitle>
        <ItemDescription>evilrabbit@vercel.com</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Button variant="ghost" size="icon" className="rounded-full">
          <PlusIcon />
        </Button>
      </ItemActions>
    </Item>
  </ItemGroup>
))

/** Use `ItemHeader` to add a header above the item content. */
export const Header = meta.story(() => (
  <div className="flex w-full max-w-xl flex-col gap-6">
    <ItemGroup className="grid grid-cols-3 gap-4">
      <Item variant="outline">
        <ItemHeader>
          <Image
            src="https://images.unsplash.com/photo-1650804068570-7fb2e3dbf888?q=80&w=640&auto=format&fit=crop"
            alt="v0-1.5-sm"
            width={128}
            height={128}
            className="aspect-square w-full rounded-sm object-cover"
          />
        </ItemHeader>
        <ItemContent>
          <ItemTitle>v0-1.5-sm</ItemTitle>
          <ItemDescription>Everyday tasks and UI generation.</ItemDescription>
        </ItemContent>
      </Item>
      <Item variant="outline">
        <ItemHeader>
          <Image
            src="https://images.unsplash.com/photo-1610280777472-54133d004c8c?q=80&w=640&auto=format&fit=crop"
            alt="v0-1.5-lg"
            width={128}
            height={128}
            className="aspect-square w-full rounded-sm object-cover"
          />
        </ItemHeader>
        <ItemContent>
          <ItemTitle>v0-1.5-lg</ItemTitle>
          <ItemDescription>Advanced thinking or reasoning.</ItemDescription>
        </ItemContent>
      </Item>
      <Item variant="outline">
        <ItemHeader>
          <Image
            src="https://images.unsplash.com/photo-1602146057681-08560aee8cde?q=80&w=640&auto=format&fit=crop"
            alt="v0-2.0-mini"
            width={128}
            height={128}
            className="aspect-square w-full rounded-sm object-cover"
          />
        </ItemHeader>
        <ItemContent>
          <ItemTitle>v0-2.0-mini</ItemTitle>
          <ItemDescription>Open Source model for everyone.</ItemDescription>
        </ItemContent>
      </Item>
    </ItemGroup>
  </div>
))

/**
 * Use the `render` prop to render the item as a link. The hover and focus states will be applied to the anchor element.
 *
 * ```tsx showLineNumbers
 * <Item render={<a href="/dashboard" />}>
 *   <ItemMedia variant="icon">
 *     <HomeIcon />
 *   </ItemMedia>
 *   <ItemContent>
 *     <ItemTitle>Dashboard</ItemTitle>
 *     <ItemDescription>Overview of your account and activity.</ItemDescription>
 *   </ItemContent>
 * </Item>
 * ```
 */
export const Link = meta.story(() => (
  <div className="flex w-full max-w-md flex-col gap-4">
    <Item render={<a href="#" />}>
      <ItemContent>
        <ItemTitle>Visit our documentation</ItemTitle>
        <ItemDescription>
          Learn how to get started with our components.
        </ItemDescription>
      </ItemContent>
      <ItemActions>
        <ChevronRightIcon className="size-4" />
      </ItemActions>
    </Item>
    <Item
      variant="outline"
      render={<a href="#" target="_blank" rel="noopener noreferrer" />}
    >
      <ItemContent>
        <ItemTitle>External resource</ItemTitle>
        <ItemDescription>
          Opens in a new tab with security attributes.
        </ItemDescription>
      </ItemContent>
      <ItemActions>
        <ExternalLinkIcon className="size-4" />
      </ItemActions>
    </Item>
  </div>
))

export const Dropdown = meta.story(() => (
  <DropdownMenu>
    <DropdownMenuTrigger render={<Button variant="outline" />}>
      Select <ChevronDownIcon />
    </DropdownMenuTrigger>
    <DropdownMenuContent className="w-48" align="end">
      <DropdownMenuGroup>
        <DropdownMenuItem>
          <Item size="xs" className="w-full p-2">
            <ItemMedia>
              <Avatar className="size-[--spacing(6.5)]">
                <AvatarImage
                  src="https://github.com/shadcn.png"
                  className="grayscale"
                />
                <AvatarFallback>s</AvatarFallback>
              </Avatar>
            </ItemMedia>
            <ItemContent className="gap-0">
              <ItemTitle>shadcn</ItemTitle>
              <ItemDescription className="leading-none">
                shadcn@vercel.com
              </ItemDescription>
            </ItemContent>
          </Item>
        </DropdownMenuItem>
        <DropdownMenuItem>
          <Item size="xs" className="w-full p-2">
            <ItemMedia>
              <Avatar className="size-[--spacing(6.5)]">
                <AvatarImage
                  src="https://github.com/maxleiter.png"
                  className="grayscale"
                />
                <AvatarFallback>m</AvatarFallback>
              </Avatar>
            </ItemMedia>
            <ItemContent className="gap-0">
              <ItemTitle>maxleiter</ItemTitle>
              <ItemDescription className="leading-none">
                maxleiter@vercel.com
              </ItemDescription>
            </ItemContent>
          </Item>
        </DropdownMenuItem>
        <DropdownMenuItem>
          <Item size="xs" className="w-full p-2">
            <ItemMedia>
              <Avatar className="size-[--spacing(6.5)]">
                <AvatarImage
                  src="https://github.com/evilrabbit.png"
                  className="grayscale"
                />
                <AvatarFallback>e</AvatarFallback>
              </Avatar>
            </ItemMedia>
            <ItemContent className="gap-0">
              <ItemTitle>evilrabbit</ItemTitle>
              <ItemDescription className="leading-none">
                evilrabbit@vercel.com
              </ItemDescription>
            </ItemContent>
          </Item>
        </DropdownMenuItem>
      </DropdownMenuGroup>
    </DropdownMenuContent>
  </DropdownMenu>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <div className="flex w-full max-w-md flex-col gap-6" dir="rtl">
    <Item variant="outline" dir="rtl">
      <ItemContent>
        <ItemTitle>عنصر أساسي</ItemTitle>
        <ItemDescription>عنصر بسيط يحتوي على عنوان ووصف.</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Button variant="outline" size="sm">
          إجراء
        </Button>
      </ItemActions>
    </Item>
    <Item variant="outline" size="sm" render={<a href="#" />} dir="rtl">
      <ItemMedia>
        <BadgeCheckIcon className="size-5" />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>تم التحقق من ملفك الشخصي.</ItemTitle>
      </ItemContent>
      <ItemActions>
        <ChevronRightIcon className="size-4" />
      </ItemActions>
    </Item>
  </div>
))

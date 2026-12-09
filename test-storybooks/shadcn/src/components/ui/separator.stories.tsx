import { Separator } from "@/components/ui/separator"

import preview from "#.storybook/preview"

/** Visually or semantically separates content. */
const meta = preview.meta({
  title: "Components/Separator",
  component: Separator,
})

export const Demo = meta.story(() => (
  <div className="flex max-w-sm flex-col gap-4 text-sm">
    <div className="flex flex-col gap-1.5">
      <div className="leading-none font-medium">shadcn/ui</div>
      <div className="text-muted-foreground">
        The Foundation for your Design System
      </div>
    </div>
    <Separator />
    <div>
      A set of beautifully designed components that you can customize, extend,
      and build on.
    </div>
  </div>
))

/** Use `orientation="vertical"` for a vertical separator. */
export const Vertical = meta.story(() => (
  <div className="flex h-5 items-center gap-4 text-sm">
    <div>Blog</div>
    <Separator orientation="vertical" />
    <div>Docs</div>
    <Separator orientation="vertical" />
    <div>Source</div>
  </div>
))

/** Vertical separators between menu items with descriptions. */
export const Menu = meta.story(() => (
  <div className="flex items-center gap-2 text-sm md:gap-4">
    <div className="flex flex-col gap-1">
      <span className="font-medium">Settings</span>
      <span className="text-xs text-muted-foreground">Manage preferences</span>
    </div>
    <Separator orientation="vertical" />
    <div className="flex flex-col gap-1">
      <span className="font-medium">Account</span>
      <span className="text-xs text-muted-foreground">Profile & security</span>
    </div>
    <Separator orientation="vertical" className="hidden md:block" />
    <div className="hidden flex-col gap-1 md:flex">
      <span className="font-medium">Help</span>
      <span className="text-xs text-muted-foreground">Support & docs</span>
    </div>
  </div>
))

/** Horizontal separators between list items. */
export const List = meta.story(() => (
  <div className="flex w-full max-w-sm flex-col gap-2 text-sm">
    <dl className="flex items-center justify-between">
      <dt>Item 1</dt>
      <dd className="text-muted-foreground">Value 1</dd>
    </dl>
    <Separator />
    <dl className="flex items-center justify-between">
      <dt>Item 2</dt>
      <dd className="text-muted-foreground">Value 2</dd>
    </dl>
    <Separator />
    <dl className="flex items-center justify-between">
      <dt>Item 3</dt>
      <dd className="text-muted-foreground">Value 3</dd>
    </dl>
  </div>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <div className="flex max-w-sm flex-col gap-4 text-sm" dir="rtl">
    <div className="flex flex-col gap-1.5">
      <div className="leading-none font-medium">shadcn/ui</div>
      <div className="text-muted-foreground">الأساس لنظام التصميم الخاص بك</div>
    </div>
    <Separator />
    <div>
      مجموعة من المكونات المصممة بشكل جميل يمكنك تخصيصها وتوسيعها والبناء عليها.
    </div>
  </div>
))

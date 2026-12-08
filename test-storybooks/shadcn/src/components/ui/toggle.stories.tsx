import { Toggle } from "@/components/ui/toggle"
import { BoldIcon, BookmarkIcon, ItalicIcon } from "lucide-react"

import preview from "#.storybook/preview"

const meta = preview.meta({ title: "Components/Toggle", component: Toggle })

/** The icon is filled while the toggle is pressed. */
export const Demo = meta.story(() => (
  <Toggle size="sm" variant="outline">
    <BookmarkIcon className="group-aria-pressed/toggle:fill-foreground" />
    Bookmark
  </Toggle>
))

export const Outline = meta.story(() => (
  <div className="flex flex-wrap items-center gap-2">
    <Toggle variant="outline">
      <ItalicIcon />
      Italic
    </Toggle>
    <Toggle variant="outline">
      <BoldIcon />
      Bold
    </Toggle>
  </div>
))

export const ToggleText = meta.story(() => (
  <Toggle>
    <ItalicIcon />
    Italic
  </Toggle>
))

export const Sizes = meta.story(() => (
  <div className="flex flex-wrap items-center gap-2">
    <Toggle variant="outline" size="sm">
      Small
    </Toggle>
    <Toggle variant="outline" size="default">
      Default
    </Toggle>
    <Toggle variant="outline" size="lg">
      Large
    </Toggle>
  </div>
))

export const Disabled = meta.story(() => (
  <div className="flex flex-wrap items-center gap-2">
    <Toggle disabled>Disabled</Toggle>
    <Toggle variant="outline" disabled>
      Disabled
    </Toggle>
  </div>
))

export const Rtl = meta.story(() => (
  <Toggle dir="rtl" lang="ar" size="sm" variant="outline">
    <BookmarkIcon className="group-aria-pressed/toggle:fill-foreground" />
    إشارة مرجعية
  </Toggle>
))

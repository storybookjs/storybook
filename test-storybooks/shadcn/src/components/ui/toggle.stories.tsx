import { Toggle } from "@/components/ui/toggle"
import { BoldIcon, BookmarkIcon, ItalicIcon } from "lucide-react"

import preview from "#.storybook/preview"

const meta = preview.meta({ title: "Components/Toggle", component: Toggle })

/** The icon is filled while the toggle is pressed. */
export const Demo = meta.story(() => (
  <Toggle aria-label="Toggle bookmark" size="sm" variant="outline">
    <BookmarkIcon className="group-aria-pressed/toggle:fill-foreground" />
    Bookmark
  </Toggle>
))

export const Outline = meta.story(() => (
  <div className="flex flex-wrap items-center gap-2">
    <Toggle variant="outline" aria-label="Toggle italic">
      <ItalicIcon />
      Italic
    </Toggle>
    <Toggle variant="outline" aria-label="Toggle bold">
      <BoldIcon />
      Bold
    </Toggle>
  </div>
))

export const ToggleText = meta.story(() => (
  <Toggle aria-label="Toggle italic">
    <ItalicIcon />
    Italic
  </Toggle>
))

export const Sizes = meta.story(() => (
  <div className="flex flex-wrap items-center gap-2">
    <Toggle variant="outline" aria-label="Toggle small" size="sm">
      Small
    </Toggle>
    <Toggle variant="outline" aria-label="Toggle default" size="default">
      Default
    </Toggle>
    <Toggle variant="outline" aria-label="Toggle large" size="lg">
      Large
    </Toggle>
  </div>
))

export const Disabled = meta.story(() => (
  <div className="flex flex-wrap items-center gap-2">
    <Toggle aria-label="Toggle disabled" disabled>
      Disabled
    </Toggle>
    <Toggle variant="outline" aria-label="Toggle disabled outline" disabled>
      Disabled
    </Toggle>
  </div>
))

export const Rtl = meta.story(() => (
  <Toggle aria-label="Toggle bookmark" size="sm" variant="outline" dir="rtl">
    <BookmarkIcon className="group-aria-pressed/toggle:fill-foreground" />
    إشارة مرجعية
  </Toggle>
))

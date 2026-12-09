import { Badge } from "@/components/ui/badge"
import { Spinner } from "@/components/ui/spinner"
import { ArrowUpRightIcon, BadgeCheck, BookmarkIcon } from "lucide-react"

import preview from "#.storybook/preview"

/** Displays a badge or a component that looks like a badge. */
const meta = preview.meta({ title: "Components/Badge", component: Badge })

export const Demo = meta.story(() => (
  <div className="flex w-full flex-wrap justify-center gap-2">
    <Badge>Badge</Badge>
    <Badge variant="secondary">Secondary</Badge>
    <Badge variant="destructive">Destructive</Badge>
    <Badge variant="outline">Outline</Badge>
  </div>
))

/** Use the `variant` prop to change the variant of the badge. */
export const Variants = meta.story(() => (
  <div className="flex flex-wrap gap-2">
    <Badge>Default</Badge>
    <Badge variant="secondary">Secondary</Badge>
    <Badge variant="destructive">Destructive</Badge>
    <Badge variant="outline">Outline</Badge>
    <Badge variant="ghost">Ghost</Badge>
  </div>
))

/** You can render an icon inside the badge. Use `data-icon="inline-start"` to render the icon on the left and `data-icon="inline-end"` to render the icon on the right. */
export const Icon = meta.story(() => (
  <div className="flex flex-wrap gap-2">
    <Badge variant="secondary">
      <BadgeCheck data-icon="inline-start" />
      Verified
    </Badge>
    <Badge variant="outline">
      Bookmark
      <BookmarkIcon data-icon="inline-end" />
    </Badge>
  </div>
))

/** You can render a spinner inside the badge. Remember to add the `data-icon="inline-start"` or `data-icon="inline-end"` prop to the spinner. */
export const BadgeSpinner = meta.story(() => (
  <div className="flex flex-wrap gap-2">
    <Badge variant="destructive">
      <Spinner data-icon="inline-start" />
      Deleting
    </Badge>
    <Badge variant="secondary">
      Generating
      <Spinner data-icon="inline-end" />
    </Badge>
  </div>
))

/** Use the `render` prop to render a link as a badge. */
export const Link = meta.story(() => (
  <Badge render={<a href="#link" />}>
    Open Link <ArrowUpRightIcon data-icon="inline-end" />
  </Badge>
))

/** You can customize the colors of a badge by adding custom classes such as `bg-green-50 dark:bg-green-800` to the `Badge` component. */
export const Colors = meta.story(() => (
  <div className="flex flex-wrap gap-2">
    <Badge className="bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
      Blue
    </Badge>
    <Badge className="bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300">
      Green
    </Badge>
    <Badge className="bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300">
      Sky
    </Badge>
    <Badge className="bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300">
      Purple
    </Badge>
    <Badge className="bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300">
      Red
    </Badge>
  </div>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <div className="flex w-full flex-wrap justify-center gap-2" dir="rtl">
    <Badge>شارة</Badge>
    <Badge variant="secondary">ثانوي</Badge>
    <Badge variant="destructive">مدمر</Badge>
    <Badge variant="outline">مخطط</Badge>
    <Badge variant="secondary">
      <BadgeCheck data-icon="inline-start" />
      متحقق
    </Badge>
    <Badge variant="outline">
      إشارة مرجعية
      <BookmarkIcon data-icon="inline-end" />
    </Badge>
  </div>
))

import {
  type Translations,
  useTranslation,
} from "@/components/language-selector"
import { Badge } from "@/components/ui/badge"
import { Spinner } from "@/components/ui/spinner"
import { ArrowUpRightIcon, BadgeCheck, BookmarkIcon } from "lucide-react"

import preview from "#.storybook/preview"

const meta = preview.meta({ title: "Components/Badge", component: Badge })

export const Demo = meta.story(() => (
  <div className="flex w-full flex-wrap justify-center gap-2">
    <Badge>Badge</Badge>
    <Badge variant="secondary">Secondary</Badge>
    <Badge variant="destructive">Destructive</Badge>
    <Badge variant="outline">Outline</Badge>
  </div>
))

export const Variants = meta.story(() => (
  <div className="flex flex-wrap gap-2">
    <Badge>Default</Badge>
    <Badge variant="secondary">Secondary</Badge>
    <Badge variant="destructive">Destructive</Badge>
    <Badge variant="outline">Outline</Badge>
    <Badge variant="ghost">Ghost</Badge>
  </div>
))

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

export const Link = meta.story(() => (
  <Badge render={<a href="#link" />}>
    Open Link <ArrowUpRightIcon data-icon="inline-end" />
  </Badge>
))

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

export const Rtl = meta.story(() => {
  const translations: Translations = {
    en: {
      dir: "ltr",
      values: {
        badge: "Badge",
        secondary: "Secondary",
        destructive: "Destructive",
        outline: "Outline",
        verified: "Verified",
        bookmark: "Bookmark",
      },
    },
    ar: {
      dir: "rtl",
      values: {
        badge: "شارة",
        secondary: "ثانوي",
        destructive: "مدمر",
        outline: "مخطط",
        verified: "متحقق",
        bookmark: "إشارة مرجعية",
      },
    },
    he: {
      dir: "rtl",
      values: {
        badge: "תג",
        secondary: "משני",
        destructive: "הרסני",
        outline: "קווי מתאר",
        verified: "מאומת",
        bookmark: "סימנייה",
      },
    },
  }

  const { dir, t } = useTranslation(translations, "ar")

  return (
    <div className="flex w-full flex-wrap justify-center gap-2" dir={dir}>
      <Badge>{t.badge}</Badge>
      <Badge variant="secondary">{t.secondary}</Badge>
      <Badge variant="destructive">{t.destructive}</Badge>
      <Badge variant="outline">{t.outline}</Badge>
      <Badge variant="secondary">
        <BadgeCheck data-icon="inline-start" />
        {t.verified}
      </Badge>
      <Badge variant="outline">
        {t.bookmark}
        <BookmarkIcon data-icon="inline-end" />
      </Badge>
    </div>
  )
})

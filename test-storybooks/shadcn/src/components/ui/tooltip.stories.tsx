import {
  type Translations,
  useTranslation,
} from "@/components/language-selector"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { SaveIcon } from "lucide-react"

import preview from "#.storybook/preview"

const meta = preview.meta({ title: "Components/Tooltip", component: Tooltip })

export const Demo = meta.story(() => (
  <Tooltip>
    <TooltipTrigger render={<Button variant="outline" />}>Hover</TooltipTrigger>
    <TooltipContent>
      <p>Add to library</p>
    </TooltipContent>
  </Tooltip>
))

export const Sides = meta.story(() => (
  <div className="flex flex-wrap gap-2">
    {(["left", "top", "bottom", "right"] as const).map((side) => (
      <Tooltip key={side}>
        <TooltipTrigger
          render={<Button variant="outline" className="w-fit capitalize" />}
        >
          {side}
        </TooltipTrigger>
        <TooltipContent side={side}>
          <p>Add to library</p>
        </TooltipContent>
      </Tooltip>
    ))}
  </div>
))

export const Keyboard = meta.story(() => (
  <Tooltip>
    <TooltipTrigger render={<Button variant="outline" size="icon-sm" />}>
      <SaveIcon />
    </TooltipTrigger>
    <TooltipContent>
      Save Changes <Kbd>S</Kbd>
    </TooltipContent>
  </Tooltip>
))

export const Disabled = meta.story(() => (
  <>
    <Tooltip>
      <TooltipTrigger render={<span className="inline-block w-fit" />}>
        <Button variant="outline" disabled>
          Disabled
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        <p>This feature is currently unavailable</p>
      </TooltipContent>
    </Tooltip>
  </>
))

export const Rtl = meta.story(() => {
  const translations: Translations = {
    en: {
      dir: "ltr",
      values: {
        content: "Add to library",
        "inline-start": "Inline Start",
        left: "Left",
        top: "Top",
        bottom: "Bottom",
        right: "Right",
        "inline-end": "Inline End",
      },
    },
    ar: {
      dir: "rtl",
      values: {
        content: "إضافة إلى المكتبة",
        "inline-start": "بداية السطر",
        left: "يسار",
        top: "أعلى",
        bottom: "أسفل",
        right: "يمين",
        "inline-end": "نهاية السطر",
      },
    },
    he: {
      dir: "rtl",
      values: {
        content: "הוסף לספרייה",
        "inline-start": "תחילת השורה",
        left: "שמאל",
        top: "למעלה",
        bottom: "למטה",
        right: "ימין",
        "inline-end": "סוף השורה",
      },
    },
  }

  const physicalSides = ["left", "top", "bottom", "right"] as const

  const logicalSides = ["inline-start", "inline-end"] as const

  const { dir, t } = useTranslation(translations, "ar")

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap justify-center gap-2">
        {physicalSides.map((side) => (
          <Tooltip key={side}>
            <TooltipTrigger render={<Button variant="outline" />}>
              {t[side]}
            </TooltipTrigger>
            <TooltipContent side={side} dir={dir}>
              {t.content}
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {logicalSides.map((side) => (
          <Tooltip key={side}>
            <TooltipTrigger render={<Button variant="outline" />}>
              {t[side]}
            </TooltipTrigger>
            <TooltipContent side={side} dir={dir}>
              {t.content}
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
    </div>
  )
})

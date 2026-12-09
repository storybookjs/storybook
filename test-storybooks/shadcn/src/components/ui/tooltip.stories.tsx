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

/** Shown a moment after the pointer is on its trigger, or at once on focus. */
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
    <Tooltip>
      <TooltipTrigger
        render={<Button variant="outline" className="w-fit capitalize" />}
      >
        left
      </TooltipTrigger>
      <TooltipContent side="left">
        <p>Add to library</p>
      </TooltipContent>
    </Tooltip>
    <Tooltip>
      <TooltipTrigger
        render={<Button variant="outline" className="w-fit capitalize" />}
      >
        top
      </TooltipTrigger>
      <TooltipContent side="top">
        <p>Add to library</p>
      </TooltipContent>
    </Tooltip>
    <Tooltip>
      <TooltipTrigger
        render={<Button variant="outline" className="w-fit capitalize" />}
      >
        bottom
      </TooltipTrigger>
      <TooltipContent side="bottom">
        <p>Add to library</p>
      </TooltipContent>
    </Tooltip>
    <Tooltip>
      <TooltipTrigger
        render={<Button variant="outline" className="w-fit capitalize" />}
      >
        right
      </TooltipTrigger>
      <TooltipContent side="right">
        <p>Add to library</p>
      </TooltipContent>
    </Tooltip>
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

/** A disabled button takes no pointer: a span around it is the trigger. */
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

/** Logical sides follow the text: `inline-start` is on the right here. */
export const Rtl = meta.story(() => (
  <div className="grid gap-4">
    <div className="flex flex-wrap justify-center gap-2">
      <Tooltip>
        <TooltipTrigger render={<Button variant="outline" />}>
          يسار
        </TooltipTrigger>
        <TooltipContent side="left" dir="rtl">
          إضافة إلى المكتبة
        </TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger render={<Button variant="outline" />}>
          أعلى
        </TooltipTrigger>
        <TooltipContent side="top" dir="rtl">
          إضافة إلى المكتبة
        </TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger render={<Button variant="outline" />}>
          أسفل
        </TooltipTrigger>
        <TooltipContent side="bottom" dir="rtl">
          إضافة إلى المكتبة
        </TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger render={<Button variant="outline" />}>
          يمين
        </TooltipTrigger>
        <TooltipContent side="right" dir="rtl">
          إضافة إلى المكتبة
        </TooltipContent>
      </Tooltip>
    </div>
    <div className="flex flex-wrap justify-center gap-2">
      <Tooltip>
        <TooltipTrigger render={<Button variant="outline" />}>
          بداية السطر
        </TooltipTrigger>
        <TooltipContent side="inline-start" dir="rtl">
          إضافة إلى المكتبة
        </TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger render={<Button variant="outline" />}>
          نهاية السطر
        </TooltipTrigger>
        <TooltipContent side="inline-end" dir="rtl">
          إضافة إلى المكتبة
        </TooltipContent>
      </Tooltip>
    </div>
  </div>
))

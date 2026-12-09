import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"

import preview from "#.storybook/preview"

const meta = preview.meta({ title: "Components/Label", component: Label })

/** A label names the control its `htmlFor` points to: clicking it checks the box. */
export const Demo = meta.story(() => (
  <div className="flex gap-2">
    <Checkbox id="terms" />
    <Label htmlFor="terms">Accept terms and conditions</Label>
  </div>
))

export const Rtl = meta.story(() => (
  <div className="flex gap-2" dir="rtl">
    <Checkbox id="terms-rtl" dir="rtl" />
    <Label htmlFor="terms-rtl" dir="rtl">
      قبول الشروط والأحكام
    </Label>
  </div>
))

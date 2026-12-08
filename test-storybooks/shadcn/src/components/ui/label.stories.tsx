import {
  type Translations,
  useTranslation,
} from "@/components/language-selector"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"

import preview from "#.storybook/preview"

const meta = preview.meta({ title: "Components/Label", component: Label })

export const Demo = meta.story(() => (
  <div className="flex gap-2">
    <Checkbox id="terms" />
    <Label htmlFor="terms">Accept terms and conditions</Label>
  </div>
))

export const Rtl = meta.story(() => {
  const translations: Translations = {
    en: {
      dir: "ltr",
      values: {
        label: "Accept terms and conditions",
      },
    },
    ar: {
      dir: "rtl",
      values: {
        label: "قبول الشروط والأحكام",
      },
    },
    he: {
      dir: "rtl",
      values: {
        label: "קבל תנאים והגבלות",
      },
    },
  }

  const { dir, t } = useTranslation(translations, "ar")

  return (
    <div className="flex gap-2" dir={dir}>
      <Checkbox id="terms-rtl" dir={dir} />
      <Label htmlFor="terms-rtl" dir={dir}>
        {t.label}
      </Label>
    </div>
  )
})

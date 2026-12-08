import {
  type Translations,
  useTranslation,
} from "@/components/language-selector"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"

import preview from "#.storybook/preview"

const meta = preview.meta({
  title: "Components/Radio Group",
  component: RadioGroup,
})

export const Demo = meta.story(() => (
  <RadioGroup defaultValue="comfortable" className="w-fit">
    <div className="flex items-center gap-3">
      <RadioGroupItem value="default" id="r1" />
      <Label htmlFor="r1">Default</Label>
    </div>
    <div className="flex items-center gap-3">
      <RadioGroupItem value="comfortable" id="r2" />
      <Label htmlFor="r2">Comfortable</Label>
    </div>
    <div className="flex items-center gap-3">
      <RadioGroupItem value="compact" id="r3" />
      <Label htmlFor="r3">Compact</Label>
    </div>
  </RadioGroup>
))

export const Description = meta.story(() => (
  <RadioGroup defaultValue="comfortable" className="w-fit">
    <Field orientation="horizontal">
      <RadioGroupItem value="default" id="desc-r1" />
      <FieldContent>
        <FieldLabel htmlFor="desc-r1">Default</FieldLabel>
        <FieldDescription>
          Standard spacing for most use cases.
        </FieldDescription>
      </FieldContent>
    </Field>
    <Field orientation="horizontal">
      <RadioGroupItem value="comfortable" id="desc-r2" />
      <FieldContent>
        <FieldLabel htmlFor="desc-r2">Comfortable</FieldLabel>
        <FieldDescription>More space between elements.</FieldDescription>
      </FieldContent>
    </Field>
    <Field orientation="horizontal">
      <RadioGroupItem value="compact" id="desc-r3" />
      <FieldContent>
        <FieldLabel htmlFor="desc-r3">Compact</FieldLabel>
        <FieldDescription>Minimal spacing for dense layouts.</FieldDescription>
      </FieldContent>
    </Field>
  </RadioGroup>
))

export const ChoiceCard = meta.story(() => (
  <RadioGroup defaultValue="plus" className="max-w-sm">
    <FieldLabel htmlFor="plus-plan">
      <Field orientation="horizontal">
        <FieldContent>
          <FieldTitle>Plus</FieldTitle>
          <FieldDescription>For individuals and small teams.</FieldDescription>
        </FieldContent>
        <RadioGroupItem value="plus" id="plus-plan" />
      </Field>
    </FieldLabel>
    <FieldLabel htmlFor="pro-plan">
      <Field orientation="horizontal">
        <FieldContent>
          <FieldTitle>Pro</FieldTitle>
          <FieldDescription>For growing businesses.</FieldDescription>
        </FieldContent>
        <RadioGroupItem value="pro" id="pro-plan" />
      </Field>
    </FieldLabel>
    <FieldLabel htmlFor="enterprise-plan">
      <Field orientation="horizontal">
        <FieldContent>
          <FieldTitle>Enterprise</FieldTitle>
          <FieldDescription>For large teams and enterprises.</FieldDescription>
        </FieldContent>
        <RadioGroupItem value="enterprise" id="enterprise-plan" />
      </Field>
    </FieldLabel>
  </RadioGroup>
))

export const Fieldset = meta.story(() => (
  <FieldSet className="w-full max-w-xs">
    <FieldLegend variant="label">Subscription Plan</FieldLegend>
    <FieldDescription>
      Yearly and lifetime plans offer significant savings.
    </FieldDescription>
    <RadioGroup defaultValue="monthly">
      <Field orientation="horizontal">
        <RadioGroupItem value="monthly" id="plan-monthly" />
        <FieldLabel htmlFor="plan-monthly" className="font-normal">
          Monthly ($9.99/month)
        </FieldLabel>
      </Field>
      <Field orientation="horizontal">
        <RadioGroupItem value="yearly" id="plan-yearly" />
        <FieldLabel htmlFor="plan-yearly" className="font-normal">
          Yearly ($99.99/year)
        </FieldLabel>
      </Field>
      <Field orientation="horizontal">
        <RadioGroupItem value="lifetime" id="plan-lifetime" />
        <FieldLabel htmlFor="plan-lifetime" className="font-normal">
          Lifetime ($299.99)
        </FieldLabel>
      </Field>
    </RadioGroup>
  </FieldSet>
))

export const Disabled = meta.story(() => (
  <RadioGroup defaultValue="option2" className="w-fit">
    <Field orientation="horizontal" data-disabled>
      <RadioGroupItem value="option1" id="disabled-1" disabled />
      <FieldLabel htmlFor="disabled-1" className="font-normal">
        Disabled
      </FieldLabel>
    </Field>
    <Field orientation="horizontal">
      <RadioGroupItem value="option2" id="disabled-2" />
      <FieldLabel htmlFor="disabled-2" className="font-normal">
        Option 2
      </FieldLabel>
    </Field>
    <Field orientation="horizontal">
      <RadioGroupItem value="option3" id="disabled-3" />
      <FieldLabel htmlFor="disabled-3" className="font-normal">
        Option 3
      </FieldLabel>
    </Field>
  </RadioGroup>
))

export const Invalid = meta.story(() => (
  <FieldSet className="w-full max-w-xs">
    <FieldLegend variant="label">Notification Preferences</FieldLegend>
    <FieldDescription>
      Choose how you want to receive notifications.
    </FieldDescription>
    <RadioGroup defaultValue="email">
      <Field orientation="horizontal" data-invalid>
        <RadioGroupItem value="email" id="invalid-email" aria-invalid />
        <FieldLabel htmlFor="invalid-email" className="font-normal">
          Email only
        </FieldLabel>
      </Field>
      <Field orientation="horizontal" data-invalid>
        <RadioGroupItem value="sms" id="invalid-sms" aria-invalid />
        <FieldLabel htmlFor="invalid-sms" className="font-normal">
          SMS only
        </FieldLabel>
      </Field>
      <Field orientation="horizontal" data-invalid>
        <RadioGroupItem value="both" id="invalid-both" aria-invalid />
        <FieldLabel htmlFor="invalid-both" className="font-normal">
          Both Email & SMS
        </FieldLabel>
      </Field>
    </RadioGroup>
  </FieldSet>
))

export const Rtl = meta.story(() => {
  const translations: Translations = {
    en: {
      dir: "ltr",
      values: {
        default: "Default",
        defaultDescription: "Standard spacing for most use cases.",
        comfortable: "Comfortable",
        comfortableDescription: "More space between elements.",
        compact: "Compact",
        compactDescription: "Minimal spacing for dense layouts.",
      },
    },
    ar: {
      dir: "rtl",
      values: {
        default: "افتراضي",
        defaultDescription: "تباعد قياسي لمعظم حالات الاستخدام.",
        comfortable: "مريح",
        comfortableDescription: "مساحة أكبر بين العناصر.",
        compact: "مضغوط",
        compactDescription: "تباعد أدنى للتخطيطات الكثيفة.",
      },
    },
    he: {
      dir: "rtl",
      values: {
        default: "ברירת מחדל",
        defaultDescription: "ריווח סטנדרטי לרוב מקרי השימוש.",
        comfortable: "נוח",
        comfortableDescription: "יותר מקום בין האלמנטים.",
        compact: "קומפקטי",
        compactDescription: "ריווח מינימלי לפריסות צפופות.",
      },
    },
  }

  const { dir, t } = useTranslation(translations, "ar")

  return (
    <RadioGroup defaultValue="comfortable" className="w-fit" dir={dir}>
      <Field orientation="horizontal">
        <RadioGroupItem value="default" id="r1-rtl" dir={dir} />
        <FieldContent>
          <FieldLabel htmlFor="r1-rtl" dir={dir}>
            {t.default}
          </FieldLabel>
          <FieldDescription dir={dir}>{t.defaultDescription}</FieldDescription>
        </FieldContent>
      </Field>
      <Field orientation="horizontal">
        <RadioGroupItem value="comfortable" id="r2-rtl" dir={dir} />
        <FieldContent>
          <FieldLabel htmlFor="r2-rtl" dir={dir}>
            {t.comfortable}
          </FieldLabel>
          <FieldDescription dir={dir}>
            {t.comfortableDescription}
          </FieldDescription>
        </FieldContent>
      </Field>
      <Field orientation="horizontal">
        <RadioGroupItem value="compact" id="r3-rtl" dir={dir} />
        <FieldContent>
          <FieldLabel htmlFor="r3-rtl" dir={dir}>
            {t.compact}
          </FieldLabel>
          <FieldDescription dir={dir}>{t.compactDescription}</FieldDescription>
        </FieldContent>
      </Field>
    </RadioGroup>
  )
})

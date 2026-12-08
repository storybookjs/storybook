import {
  type Translations,
  useTranslation,
} from "@/components/language-selector"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"

import preview from "#.storybook/preview"

const meta = preview.meta({ title: "Components/Textarea", component: Textarea })

export const Demo = meta.story(() => (
  <Textarea placeholder="Type your message here." />
))

export const TextareaField = meta.story(() => (
  <Field>
    <FieldLabel htmlFor="textarea-message">Message</FieldLabel>
    <FieldDescription>Enter your message below.</FieldDescription>
    <Textarea id="textarea-message" placeholder="Type your message here." />
  </Field>
))

export const Disabled = meta.story(() => (
  <Field data-disabled>
    <FieldLabel htmlFor="textarea-disabled">Message</FieldLabel>
    <Textarea
      id="textarea-disabled"
      placeholder="Type your message here."
      disabled
    />
  </Field>
))

export const Invalid = meta.story(() => (
  <Field data-invalid>
    <FieldLabel htmlFor="textarea-invalid">Message</FieldLabel>
    <Textarea
      id="textarea-invalid"
      placeholder="Type your message here."
      aria-invalid
    />
    <FieldDescription>Please enter a valid message.</FieldDescription>
  </Field>
))

export const TextareaButton = meta.story(() => (
  <div className="grid w-full gap-2">
    <Textarea placeholder="Type your message here." />
    <Button>Send message</Button>
  </div>
))

export const Rtl = meta.story(() => {
  const translations: Translations = {
    en: {
      dir: "ltr",
      values: {
        label: "Feedback",
        placeholder: "Your feedback helps us improve...",
        description: "Share your thoughts about our service.",
      },
    },
    ar: {
      dir: "rtl",
      values: {
        label: "التعليقات",
        placeholder: "تعليقاتك تساعدنا على التحسين...",
        description: "شاركنا أفكارك حول خدمتنا.",
      },
    },
    he: {
      dir: "rtl",
      values: {
        label: "משוב",
        placeholder: "המשוב שלך עוזר לנו להשתפר...",
        description: "שתף את מחשבותיך על השירות שלנו.",
      },
    },
  }

  const { dir, t } = useTranslation(translations, "ar")

  return (
    <Field className="w-full max-w-xs" dir={dir}>
      <FieldLabel htmlFor="feedback" dir={dir}>
        {t.label}
      </FieldLabel>
      <Textarea id="feedback" placeholder={t.placeholder} dir={dir} rows={4} />
      <FieldDescription dir={dir}>{t.description}</FieldDescription>
    </Field>
  )
})

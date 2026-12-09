import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"

import preview from "#.storybook/preview"

const meta = preview.meta({ title: "Components/Textarea", component: Textarea })

export const Demo = meta.story(() => (
  <Textarea placeholder="Type your message here." />
))

/** In a `Field`, with a `FieldLabel` and a `FieldDescription`. */
export const TextareaField = meta.story(() => (
  <Field>
    <FieldLabel htmlFor="textarea-message">Message</FieldLabel>
    <FieldDescription>Enter your message below.</FieldDescription>
    <Textarea id="textarea-message" placeholder="Type your message here." />
  </Field>
))

/** `disabled` disables the textarea; `data-disabled` on the `Field` styles its label. */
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

/** `aria-invalid` marks the textarea invalid; `data-invalid` on the `Field` styles the rest. */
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

export const Rtl = meta.story(() => (
  <Field className="w-full max-w-xs" dir="rtl">
    <FieldLabel htmlFor="feedback" dir="rtl">
      التعليقات
    </FieldLabel>
    <Textarea
      id="feedback"
      placeholder="تعليقاتك تساعدنا على التحسين..."
      dir="rtl"
      rows={4}
    />
    <FieldDescription dir="rtl">شاركنا أفكارك حول خدمتنا.</FieldDescription>
  </Field>
))

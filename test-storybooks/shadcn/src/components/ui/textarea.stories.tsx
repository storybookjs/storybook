import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"

import preview from "#.storybook/preview"

/** Displays a form textarea or a component that looks like a textarea. */
const meta = preview.meta({ title: "Components/Textarea", component: Textarea })

export const Demo = meta.story(() => (
  <Textarea placeholder="Type your message here." />
))

/** Use `Field`, `FieldLabel`, and `FieldDescription` to create a textarea with a label and description. */
export const TextareaField = meta.story(() => (
  <Field>
    <FieldLabel htmlFor="textarea-message">Message</FieldLabel>
    <FieldDescription>Enter your message below.</FieldDescription>
    <Textarea id="textarea-message" placeholder="Type your message here." />
  </Field>
))

/** Use the `disabled` prop to disable the textarea. To style the disabled state, add the `data-disabled` attribute to the `Field` component. */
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

/** Use the `aria-invalid` prop to mark the textarea as invalid. To style the invalid state, add the `data-invalid` attribute to the `Field` component. */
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

/** Pair with `Button` to create a textarea with a submit button. */
export const TextareaButton = meta.story(() => (
  <div className="grid w-full gap-2">
    <Textarea placeholder="Type your message here." />
    <Button>Send message</Button>
  </div>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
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

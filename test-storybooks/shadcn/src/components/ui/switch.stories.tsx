import {
  type Translations,
  useTranslation,
} from "@/components/language-selector"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"

import preview from "#.storybook/preview"

const meta = preview.meta({ title: "Components/Switch", component: Switch })

export const Demo = meta.story(() => (
  <div className="flex items-center space-x-2">
    <Switch id="airplane-mode" />
    <Label htmlFor="airplane-mode">Airplane Mode</Label>
  </div>
))

export const Description = meta.story(() => (
  <Field orientation="horizontal" className="max-w-sm">
    <FieldContent>
      <FieldLabel htmlFor="switch-focus-mode">Share across devices</FieldLabel>
      <FieldDescription>
        Focus is shared across devices, and turns off when you leave the app.
      </FieldDescription>
    </FieldContent>
    <Switch id="switch-focus-mode" />
  </Field>
))

export const ChoiceCard = meta.story(() => (
  <FieldGroup className="w-full max-w-sm">
    <FieldLabel htmlFor="switch-share">
      <Field orientation="horizontal">
        <FieldContent>
          <FieldTitle>Share across devices</FieldTitle>
          <FieldDescription>
            Focus is shared across devices, and turns off when you leave the
            app.
          </FieldDescription>
        </FieldContent>
        <Switch id="switch-share" />
      </Field>
    </FieldLabel>
    <FieldLabel htmlFor="switch-notifications">
      <Field orientation="horizontal">
        <FieldContent>
          <FieldTitle>Enable notifications</FieldTitle>
          <FieldDescription>
            Receive notifications when focus mode is enabled or disabled.
          </FieldDescription>
        </FieldContent>
        <Switch id="switch-notifications" defaultChecked />
      </Field>
    </FieldLabel>
  </FieldGroup>
))

export const Disabled = meta.story(() => (
  <Field orientation="horizontal" data-disabled className="w-fit">
    <Switch id="switch-disabled-unchecked" disabled />
    <FieldLabel htmlFor="switch-disabled-unchecked">Disabled</FieldLabel>
  </Field>
))

export const Invalid = meta.story(() => (
  <Field orientation="horizontal" className="max-w-sm" data-invalid>
    <FieldContent>
      <FieldLabel htmlFor="switch-terms">
        Accept terms and conditions
      </FieldLabel>
      <FieldDescription>
        You must accept the terms and conditions to continue.
      </FieldDescription>
    </FieldContent>
    <Switch id="switch-terms" aria-invalid />
  </Field>
))

export const Sizes = meta.story(() => (
  <FieldGroup className="w-full max-w-[10rem]">
    <Field orientation="horizontal">
      <Switch id="switch-size-sm" size="sm" />
      <FieldLabel htmlFor="switch-size-sm">Small</FieldLabel>
    </Field>
    <Field orientation="horizontal">
      <Switch id="switch-size-default" size="default" />
      <FieldLabel htmlFor="switch-size-default">Default</FieldLabel>
    </Field>
  </FieldGroup>
))

export const Rtl = meta.story(() => {
  const translations: Translations = {
    en: {
      dir: "ltr",
      values: {
        label: "Share across devices",
        description:
          "Focus is shared across devices, and turns off when you leave the app.",
      },
    },
    ar: {
      dir: "rtl",
      values: {
        label: "المشاركة عبر الأجهزة",
        description:
          "يتم مشاركة التركيز عبر الأجهزة، ويتم إيقاف تشغيله عند مغادرة التطبيق.",
      },
    },
    he: {
      dir: "rtl",
      values: {
        label: "שיתוף בין מכשירים",
        description: "המיקוד משותף בין מכשירים, וכבה כשאתה עוזב את האפליקציה.",
      },
    },
  }

  const { dir, t } = useTranslation(translations, "ar")

  return (
    <Field orientation="horizontal" className="max-w-sm" dir={dir}>
      <FieldContent>
        <FieldLabel htmlFor="switch-focus-mode-rtl" dir={dir}>
          {t.label}
        </FieldLabel>
        <FieldDescription dir={dir}>{t.description}</FieldDescription>
      </FieldContent>
      <Switch id="switch-focus-mode-rtl" dir={dir} />
    </Field>
  )
})

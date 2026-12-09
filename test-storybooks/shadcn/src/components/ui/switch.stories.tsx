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

/** A control that allows the user to toggle between checked and not checked. */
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

/** Card-style selection where `FieldLabel` wraps the entire `Field` for a clickable card pattern. */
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

/** Add the `disabled` prop to the `Switch` component to disable the switch. Add the `data-disabled` prop to the `Field` component for styling. */
export const Disabled = meta.story(() => (
  <Field orientation="horizontal" data-disabled className="w-fit">
    <Switch id="switch-disabled-unchecked" disabled />
    <FieldLabel htmlFor="switch-disabled-unchecked">Disabled</FieldLabel>
  </Field>
))

/** Add the `aria-invalid` prop to the `Switch` component to indicate an invalid state. Add the `data-invalid` prop to the `Field` component for styling. */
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

/** Use the `size` prop to change the size of the switch. */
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

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <Field orientation="horizontal" className="max-w-sm" dir="rtl">
    <FieldContent>
      <FieldLabel htmlFor="switch-focus-mode-rtl" dir="rtl">
        المشاركة عبر الأجهزة
      </FieldLabel>
      <FieldDescription dir="rtl">
        يتم مشاركة التركيز عبر الأجهزة، ويتم إيقاف تشغيله عند مغادرة التطبيق.
      </FieldDescription>
    </FieldContent>
    <Switch id="switch-focus-mode-rtl" dir="rtl" />
  </Field>
))

import {
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from "@/components/ui/native-select"

import preview from "#.storybook/preview"

/**
 * A styled native HTML select element with consistent design system integration.
 *
 * <Callout variant="info" icon={<InfoIcon className="translate-y-[3px]!" />}>
 * For a styled select component, see the [Select](/docs/components/select)
 * component.
 */
const meta = preview.meta({
  title: "Components/Native Select",
  component: NativeSelect,
})

export const Demo = meta.story(() => (
  <NativeSelect>
    <NativeSelectOption value="">Select status</NativeSelectOption>
    <NativeSelectOption value="todo">Todo</NativeSelectOption>
    <NativeSelectOption value="in-progress">In Progress</NativeSelectOption>
    <NativeSelectOption value="done">Done</NativeSelectOption>
    <NativeSelectOption value="cancelled">Cancelled</NativeSelectOption>
  </NativeSelect>
))

/** Use `NativeSelectOptGroup` to organize options into categories. */
export const Groups = meta.story(() => (
  <NativeSelect>
    <NativeSelectOption value="">Select department</NativeSelectOption>
    <NativeSelectOptGroup label="Engineering">
      <NativeSelectOption value="frontend">Frontend</NativeSelectOption>
      <NativeSelectOption value="backend">Backend</NativeSelectOption>
      <NativeSelectOption value="devops">DevOps</NativeSelectOption>
    </NativeSelectOptGroup>
    <NativeSelectOptGroup label="Sales">
      <NativeSelectOption value="sales-rep">Sales Rep</NativeSelectOption>
      <NativeSelectOption value="account-manager">
        Account Manager
      </NativeSelectOption>
      <NativeSelectOption value="sales-director">
        Sales Director
      </NativeSelectOption>
    </NativeSelectOptGroup>
    <NativeSelectOptGroup label="Operations">
      <NativeSelectOption value="support">Customer Support</NativeSelectOption>
      <NativeSelectOption value="product-manager">
        Product Manager
      </NativeSelectOption>
      <NativeSelectOption value="ops-manager">
        Operations Manager
      </NativeSelectOption>
    </NativeSelectOptGroup>
  </NativeSelect>
))

/** Add the `disabled` prop to the `NativeSelect` component to disable the select. */
export const Disabled = meta.story(() => (
  <NativeSelect disabled>
    <NativeSelectOption value="">Disabled</NativeSelectOption>
    <NativeSelectOption value="apple">Apple</NativeSelectOption>
    <NativeSelectOption value="banana">Banana</NativeSelectOption>
    <NativeSelectOption value="blueberry">Blueberry</NativeSelectOption>
  </NativeSelect>
))

/** Use `aria-invalid` to show validation errors and the `data-invalid` attribute to the `Field` component for styling. */
export const Invalid = meta.story(() => (
  <NativeSelect aria-invalid="true">
    <NativeSelectOption value="">Error state</NativeSelectOption>
    <NativeSelectOption value="apple">Apple</NativeSelectOption>
    <NativeSelectOption value="banana">Banana</NativeSelectOption>
    <NativeSelectOption value="blueberry">Blueberry</NativeSelectOption>
  </NativeSelect>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <NativeSelect dir="rtl">
    <NativeSelectOption value="">اختر الحالة</NativeSelectOption>
    <NativeSelectOption value="todo">مهام</NativeSelectOption>
    <NativeSelectOption value="in-progress">قيد التنفيذ</NativeSelectOption>
    <NativeSelectOption value="done">منجز</NativeSelectOption>
    <NativeSelectOption value="cancelled">ملغي</NativeSelectOption>
  </NativeSelect>
))

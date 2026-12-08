import {
  type Translations,
  useTranslation,
} from "@/components/language-selector"
import {
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from "@/components/ui/native-select"

import preview from "#.storybook/preview"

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

export const Disabled = meta.story(() => (
  <NativeSelect disabled>
    <NativeSelectOption value="">Disabled</NativeSelectOption>
    <NativeSelectOption value="apple">Apple</NativeSelectOption>
    <NativeSelectOption value="banana">Banana</NativeSelectOption>
    <NativeSelectOption value="blueberry">Blueberry</NativeSelectOption>
  </NativeSelect>
))

export const Invalid = meta.story(() => (
  <NativeSelect aria-invalid="true">
    <NativeSelectOption value="">Error state</NativeSelectOption>
    <NativeSelectOption value="apple">Apple</NativeSelectOption>
    <NativeSelectOption value="banana">Banana</NativeSelectOption>
    <NativeSelectOption value="blueberry">Blueberry</NativeSelectOption>
  </NativeSelect>
))

export const Rtl = meta.story(() => {
  const translations: Translations = {
    en: {
      dir: "ltr",
      values: {
        placeholder: "Select status",
        todo: "Todo",
        inProgress: "In Progress",
        done: "Done",
        cancelled: "Cancelled",
      },
    },
    ar: {
      dir: "rtl",
      values: {
        placeholder: "اختر الحالة",
        todo: "مهام",
        inProgress: "قيد التنفيذ",
        done: "منجز",
        cancelled: "ملغي",
      },
    },
    he: {
      dir: "rtl",
      values: {
        placeholder: "בחר סטטוס",
        todo: "לעשות",
        inProgress: "בתהליך",
        done: "הושלם",
        cancelled: "בוטל",
      },
    },
  }

  const { dir, t } = useTranslation(translations, "ar")

  return (
    <NativeSelect dir={dir}>
      <NativeSelectOption value="">{t.placeholder}</NativeSelectOption>
      <NativeSelectOption value="todo">{t.todo}</NativeSelectOption>
      <NativeSelectOption value="in-progress">
        {t.inProgress}
      </NativeSelectOption>
      <NativeSelectOption value="done">{t.done}</NativeSelectOption>
      <NativeSelectOption value="cancelled">{t.cancelled}</NativeSelectOption>
    </NativeSelect>
  )
})

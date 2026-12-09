import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import * as React from "react"

import preview from "#.storybook/preview"

/** Displays a list of options for the user to pick from—triggered by a button. */
const meta = preview.meta({ title: "Components/Select", component: Select })

export const Demo = meta.story(() => (
  <Select
    items={[
      { label: "Select a fruit", value: null },
      { label: "Apple", value: "apple" },
      { label: "Banana", value: "banana" },
      { label: "Blueberry", value: "blueberry" },
      { label: "Grapes", value: "grapes" },
      { label: "Pineapple", value: "pineapple" },
    ]}
  >
    <SelectTrigger className="w-full max-w-48">
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      <SelectGroup>
        <SelectLabel>Fruits</SelectLabel>
        <SelectItem value={null}>Select a fruit</SelectItem>
        <SelectItem value="apple">Apple</SelectItem>
        <SelectItem value="banana">Banana</SelectItem>
        <SelectItem value="blueberry">Blueberry</SelectItem>
        <SelectItem value="grapes">Grapes</SelectItem>
        <SelectItem value="pineapple">Pineapple</SelectItem>
      </SelectGroup>
    </SelectContent>
  </Select>
))

/** Use `alignItemWithTrigger` on `SelectContent` to control whether the selected item aligns with the trigger. When `true` (default), the popup positions so the selected item appears over the trigger. When `false`, the popup aligns to the trigger edge. */
export const AlignItem = meta.story(() => {
  const [alignItemWithTrigger, setAlignItemWithTrigger] = React.useState(true)

  return (
    <FieldGroup className="w-full max-w-xs">
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel htmlFor="align-item">Align Item</FieldLabel>
          <FieldDescription>
            Toggle to align the item with the trigger.
          </FieldDescription>
        </FieldContent>
        <Switch
          id="align-item"
          checked={alignItemWithTrigger}
          onCheckedChange={setAlignItemWithTrigger}
        />
      </Field>
      <Field>
        <Select
          items={[
            { label: "Select a fruit", value: null },
            { label: "Apple", value: "apple" },
            { label: "Banana", value: "banana" },
            { label: "Blueberry", value: "blueberry" },
            { label: "Grapes", value: "grapes" },
            { label: "Pineapple", value: "pineapple" },
          ]}
          defaultValue="banana"
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={alignItemWithTrigger}>
            <SelectGroup>
              <SelectItem value={null}>Select a fruit</SelectItem>
              <SelectItem value="apple">Apple</SelectItem>
              <SelectItem value="banana">Banana</SelectItem>
              <SelectItem value="blueberry">Blueberry</SelectItem>
              <SelectItem value="grapes">Grapes</SelectItem>
              <SelectItem value="pineapple">Pineapple</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
    </FieldGroup>
  )
})

/** Use `SelectGroup`, `SelectLabel`, and `SelectSeparator` to organize items. */
export const Groups = meta.story(() => (
  <Select
    items={[
      { label: "Select a fruit", value: null },
      { label: "Apple", value: "apple" },
      { label: "Banana", value: "banana" },
      { label: "Blueberry", value: "blueberry" },
      { label: "Carrot", value: "carrot" },
      { label: "Broccoli", value: "broccoli" },
      { label: "Spinach", value: "spinach" },
    ]}
  >
    <SelectTrigger className="w-full max-w-48">
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      <SelectGroup>
        <SelectLabel>Fruits</SelectLabel>
        <SelectItem value="apple">Apple</SelectItem>
        <SelectItem value="banana">Banana</SelectItem>
        <SelectItem value="blueberry">Blueberry</SelectItem>
      </SelectGroup>
      <SelectSeparator />
      <SelectGroup>
        <SelectLabel>Vegetables</SelectLabel>
        <SelectItem value="carrot">Carrot</SelectItem>
        <SelectItem value="broccoli">Broccoli</SelectItem>
        <SelectItem value="spinach">Spinach</SelectItem>
      </SelectGroup>
    </SelectContent>
  </Select>
))

/** A select with many items that scrolls. */
export const Scrollable = meta.story(() => (
  <Select
    items={[
      { label: "Select a timezone", value: null },
      { label: "Eastern Standard Time", value: "est" },
      { label: "Central Standard Time", value: "cst" },
      { label: "Mountain Standard Time", value: "mst" },
      { label: "Pacific Standard Time", value: "pst" },
      { label: "Alaska Standard Time", value: "akst" },
      { label: "Hawaii Standard Time", value: "hst" },
      { label: "Greenwich Mean Time", value: "gmt" },
      { label: "Central European Time", value: "cet" },
      { label: "Eastern European Time", value: "eet" },
      { label: "Western European Summer Time", value: "west" },
      { label: "Central Africa Time", value: "cat" },
      { label: "East Africa Time", value: "eat" },
      { label: "Moscow Time", value: "msk" },
      { label: "India Standard Time", value: "ist" },
      { label: "China Standard Time", value: "cst_china" },
      { label: "Japan Standard Time", value: "jst" },
      { label: "Korea Standard Time", value: "kst" },
      { label: "Indonesia Central Standard Time", value: "ist_indonesia" },
      { label: "Australian Western Standard Time", value: "awst" },
      { label: "Australian Central Standard Time", value: "acst" },
      { label: "Australian Eastern Standard Time", value: "aest" },
      { label: "New Zealand Standard Time", value: "nzst" },
      { label: "Fiji Time", value: "fjt" },
      { label: "Argentina Time", value: "art" },
      { label: "Bolivia Time", value: "bot" },
      { label: "Brasilia Time", value: "brt" },
      { label: "Chile Standard Time", value: "clt" },
    ]}
  >
    <SelectTrigger className="w-full max-w-64">
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      <SelectGroup>
        <SelectLabel>North America</SelectLabel>
        <SelectItem value="est">Eastern Standard Time</SelectItem>
        <SelectItem value="cst">Central Standard Time</SelectItem>
        <SelectItem value="mst">Mountain Standard Time</SelectItem>
        <SelectItem value="pst">Pacific Standard Time</SelectItem>
        <SelectItem value="akst">Alaska Standard Time</SelectItem>
        <SelectItem value="hst">Hawaii Standard Time</SelectItem>
      </SelectGroup>
      <SelectGroup>
        <SelectLabel>Europe & Africa</SelectLabel>
        <SelectItem value="gmt">Greenwich Mean Time</SelectItem>
        <SelectItem value="cet">Central European Time</SelectItem>
        <SelectItem value="eet">Eastern European Time</SelectItem>
        <SelectItem value="west">Western European Summer Time</SelectItem>
        <SelectItem value="cat">Central Africa Time</SelectItem>
        <SelectItem value="eat">East Africa Time</SelectItem>
      </SelectGroup>
      <SelectGroup>
        <SelectLabel>Asia</SelectLabel>
        <SelectItem value="msk">Moscow Time</SelectItem>
        <SelectItem value="ist">India Standard Time</SelectItem>
        <SelectItem value="cst_china">China Standard Time</SelectItem>
        <SelectItem value="jst">Japan Standard Time</SelectItem>
        <SelectItem value="kst">Korea Standard Time</SelectItem>
        <SelectItem value="ist_indonesia">
          Indonesia Central Standard Time
        </SelectItem>
      </SelectGroup>
      <SelectGroup>
        <SelectLabel>Australia & Pacific</SelectLabel>
        <SelectItem value="awst">Australian Western Standard Time</SelectItem>
        <SelectItem value="acst">Australian Central Standard Time</SelectItem>
        <SelectItem value="aest">Australian Eastern Standard Time</SelectItem>
        <SelectItem value="nzst">New Zealand Standard Time</SelectItem>
        <SelectItem value="fjt">Fiji Time</SelectItem>
      </SelectGroup>
      <SelectGroup>
        <SelectLabel>South America</SelectLabel>
        <SelectItem value="art">Argentina Time</SelectItem>
        <SelectItem value="bot">Bolivia Time</SelectItem>
        <SelectItem value="brt">Brasilia Time</SelectItem>
        <SelectItem value="clt">Chile Standard Time</SelectItem>
      </SelectGroup>
    </SelectContent>
  </Select>
))

export const Disabled = meta.story(() => (
  <Select
    items={[
      { label: "Select a fruit", value: null },
      { label: "Apple", value: "apple" },
      { label: "Banana", value: "banana" },
      { label: "Blueberry", value: "blueberry" },
      { label: "Grapes", value: "grapes" },
      { label: "Pineapple", value: "pineapple" },
    ]}
    disabled
  >
    <SelectTrigger className="w-full max-w-48">
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      <SelectGroup>
        <SelectItem value={null}>Select a fruit</SelectItem>
        <SelectItem value="apple">Apple</SelectItem>
        <SelectItem value="banana">Banana</SelectItem>
        <SelectItem value="blueberry">Blueberry</SelectItem>
        <SelectItem value="grapes" disabled>
          Grapes
        </SelectItem>
        <SelectItem value="pineapple">Pineapple</SelectItem>
      </SelectGroup>
    </SelectContent>
  </Select>
))

/**
 * Add the `data-invalid` attribute to the `Field` component and the `aria-invalid` attribute to the `SelectTrigger` component to show an error state.
 *
 * ```tsx showLineNumbers /data-invalid/ /aria-invalid/
 * <Field data-invalid>
 *   <FieldLabel>Fruit</FieldLabel>
 *   <SelectTrigger aria-invalid>
 *     <SelectValue />
 *   </SelectTrigger>
 * </Field>
 * ```
 */
export const Invalid = meta.story(() => (
  <Field data-invalid className="w-full max-w-48">
    <FieldLabel>Fruit</FieldLabel>
    <Select
      items={[
        { label: "Select a fruit", value: null },
        { label: "Apple", value: "apple" },
        { label: "Banana", value: "banana" },
        { label: "Blueberry", value: "blueberry" },
      ]}
    >
      <SelectTrigger aria-invalid>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectItem value={null}>Select a fruit</SelectItem>
          <SelectItem value="apple">Apple</SelectItem>
          <SelectItem value="banana">Banana</SelectItem>
          <SelectItem value="blueberry">Blueberry</SelectItem>
        </SelectGroup>
      </SelectContent>
    </Select>
    <FieldError>Please select a fruit.</FieldError>
  </Field>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => {
  const [selectedFruit, setSelectedFruit] = React.useState<string | null>(null)

  return (
    <Select
      items={[
        { label: "اختر فاكهة", value: null },
        { label: "تفاح", value: "apple" },
        { label: "موز", value: "banana" },
        { label: "توت أزرق", value: "blueberry" },
        { label: "عنب", value: "grapes" },
        { label: "أناناس", value: "pineapple" },
        { label: "جزر", value: "carrot" },
        { label: "بروكلي", value: "broccoli" },
        { label: "سبانخ", value: "spinach" },
      ]}
      value={selectedFruit}
      onValueChange={setSelectedFruit}
    >
      <SelectTrigger className="w-32" dir="rtl">
        <SelectValue />
      </SelectTrigger>
      <SelectContent dir="rtl" data-lang="ar">
        <SelectGroup>
          <SelectLabel>الفواكه</SelectLabel>
          <SelectItem value="apple">تفاح</SelectItem>
          <SelectItem value="banana">موز</SelectItem>
          <SelectItem value="blueberry">توت أزرق</SelectItem>
          <SelectItem value="grapes">عنب</SelectItem>
          <SelectItem value="pineapple">أناناس</SelectItem>
        </SelectGroup>
        <SelectSeparator />
        <SelectGroup>
          <SelectLabel>الخضروات</SelectLabel>
          <SelectItem value="carrot">جزر</SelectItem>
          <SelectItem value="broccoli">بروكلي</SelectItem>
          <SelectItem value="spinach">سبانخ</SelectItem>
        </SelectGroup>
      </SelectContent>
    </Select>
  )
})

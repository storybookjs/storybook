import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  Bold,
  BoldIcon,
  Italic,
  ItalicIcon,
  Underline,
  UnderlineIcon,
} from "lucide-react"
import { useState } from "react"

import preview from "#.storybook/preview"

/** A set of two-state buttons that can be toggled on or off. */
const meta = preview.meta({
  title: "Components/Toggle Group",
  component: ToggleGroup,
})

export const Demo = meta.story(() => (
  <ToggleGroup variant="outline" multiple>
    <ToggleGroupItem value="bold" aria-label="Toggle bold">
      <Bold />
    </ToggleGroupItem>
    <ToggleGroupItem value="italic" aria-label="Toggle italic">
      <Italic />
    </ToggleGroupItem>
    <ToggleGroupItem value="strikethrough" aria-label="Toggle strikethrough">
      <Underline />
    </ToggleGroupItem>
  </ToggleGroup>
))

/** Use `variant="outline"` for an outline style. */
export const Outline = meta.story(() => (
  <ToggleGroup variant="outline" defaultValue={["all"]}>
    <ToggleGroupItem value="all" aria-label="Toggle all">
      All
    </ToggleGroupItem>
    <ToggleGroupItem value="missed" aria-label="Toggle missed">
      Missed
    </ToggleGroupItem>
  </ToggleGroup>
))

/** Use the `size` prop to change the size of the toggle group. */
export const Sizes = meta.story(() => (
  <div className="flex flex-col gap-4">
    <ToggleGroup size="sm" defaultValue={["top"]} variant="outline">
      <ToggleGroupItem value="top" aria-label="Toggle top">
        Top
      </ToggleGroupItem>
      <ToggleGroupItem value="bottom" aria-label="Toggle bottom">
        Bottom
      </ToggleGroupItem>
      <ToggleGroupItem value="left" aria-label="Toggle left">
        Left
      </ToggleGroupItem>
      <ToggleGroupItem value="right" aria-label="Toggle right">
        Right
      </ToggleGroupItem>
    </ToggleGroup>
    <ToggleGroup defaultValue={["top"]} variant="outline">
      <ToggleGroupItem value="top" aria-label="Toggle top">
        Top
      </ToggleGroupItem>
      <ToggleGroupItem value="bottom" aria-label="Toggle bottom">
        Bottom
      </ToggleGroupItem>
      <ToggleGroupItem value="left" aria-label="Toggle left">
        Left
      </ToggleGroupItem>
      <ToggleGroupItem value="right" aria-label="Toggle right">
        Right
      </ToggleGroupItem>
    </ToggleGroup>
  </div>
))

/** Use `spacing` to add spacing between toggle group items. */
export const Spacing = meta.story(() => (
  <ToggleGroup size="sm" defaultValue={["top"]} variant="outline" spacing={2}>
    <ToggleGroupItem value="top" aria-label="Toggle top">
      Top
    </ToggleGroupItem>
    <ToggleGroupItem value="bottom" aria-label="Toggle bottom">
      Bottom
    </ToggleGroupItem>
    <ToggleGroupItem value="left" aria-label="Toggle left">
      Left
    </ToggleGroupItem>
    <ToggleGroupItem value="right" aria-label="Toggle right">
      Right
    </ToggleGroupItem>
  </ToggleGroup>
))

/** Use `orientation="vertical"` for vertical toggle groups. */
export const Vertical = meta.story(() => (
  <ToggleGroup
    multiple
    orientation="vertical"
    spacing={1}
    defaultValue={["bold", "italic"]}
  >
    <ToggleGroupItem value="bold" aria-label="Toggle bold">
      <BoldIcon />
    </ToggleGroupItem>
    <ToggleGroupItem value="italic" aria-label="Toggle italic">
      <ItalicIcon />
    </ToggleGroupItem>
    <ToggleGroupItem value="underline" aria-label="Toggle underline">
      <UnderlineIcon />
    </ToggleGroupItem>
  </ToggleGroup>
))

export const Disabled = meta.story(() => (
  <ToggleGroup disabled>
    <ToggleGroupItem value="bold" aria-label="Toggle bold">
      <Bold />
    </ToggleGroupItem>
    <ToggleGroupItem value="italic" aria-label="Toggle italic">
      <Italic />
    </ToggleGroupItem>
    <ToggleGroupItem value="strikethrough" aria-label="Toggle strikethrough">
      <Underline />
    </ToggleGroupItem>
  </ToggleGroup>
))

/** A custom toggle group example. */
export const FontWeightSelector = meta.story(() => {
  const [fontWeight, setFontWeight] = useState("normal")
  return (
    <Field>
      <FieldLabel>Font Weight</FieldLabel>
      <ToggleGroup
        value={[fontWeight]}
        onValueChange={(value) => setFontWeight(value[0])}
        variant="outline"
        spacing={2}
        size="lg"
      >
        <ToggleGroupItem
          value="light"
          aria-label="Light"
          className="flex size-16 flex-col items-center justify-center rounded-xl"
        >
          <span className="text-2xl leading-none font-light">Aa</span>
          <span className="text-xs text-muted-foreground">Light</span>
        </ToggleGroupItem>
        <ToggleGroupItem
          value="normal"
          aria-label="Normal"
          className="flex size-16 flex-col items-center justify-center rounded-xl"
        >
          <span className="text-2xl leading-none font-normal">Aa</span>
          <span className="text-xs text-muted-foreground">Normal</span>
        </ToggleGroupItem>
        <ToggleGroupItem
          value="medium"
          aria-label="Medium"
          className="flex size-16 flex-col items-center justify-center rounded-xl"
        >
          <span className="text-2xl leading-none font-medium">Aa</span>
          <span className="text-xs text-muted-foreground">Medium</span>
        </ToggleGroupItem>
        <ToggleGroupItem
          value="bold"
          aria-label="Bold"
          className="flex size-16 flex-col items-center justify-center rounded-xl"
        >
          <span className="text-2xl leading-none font-bold">Aa</span>
          <span className="text-xs text-muted-foreground">Bold</span>
        </ToggleGroupItem>
      </ToggleGroup>
      <FieldDescription>
        Use{" "}
        <code className="rounded-md bg-muted px-1 py-0.5 font-mono">
          font-{fontWeight}
        </code>{" "}
        to set the font weight.
      </FieldDescription>
    </Field>
  )
})

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <ToggleGroup variant="outline" defaultValue={["list"]} dir="rtl">
    <ToggleGroupItem value="list" aria-label="قائمة">
      قائمة
    </ToggleGroupItem>
    <ToggleGroupItem value="grid" aria-label="شبكة">
      شبكة
    </ToggleGroupItem>
    <ToggleGroupItem value="cards" aria-label="بطاقات">
      بطاقات
    </ToggleGroupItem>
  </ToggleGroup>
))

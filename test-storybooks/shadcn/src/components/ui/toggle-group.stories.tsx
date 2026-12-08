import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { BoldIcon, ItalicIcon, UnderlineIcon } from "lucide-react"
import { useState } from "react"

import preview from "#.storybook/preview"

const meta = preview.meta({
  title: "Components/Toggle Group",
  component: ToggleGroup,
})

/** With `multiple`, any number of the group is pressed at a time. */
export const Demo = meta.story(() => (
  <ToggleGroup aria-label="Text style" variant="outline" multiple>
    <ToggleGroupItem value="bold" aria-label="Bold">
      <BoldIcon />
    </ToggleGroupItem>
    <ToggleGroupItem value="italic" aria-label="Italic">
      <ItalicIcon />
    </ToggleGroupItem>
    <ToggleGroupItem value="underline" aria-label="Underline">
      <UnderlineIcon />
    </ToggleGroupItem>
  </ToggleGroup>
))

/** One of the group is pressed at a time. */
export const Outline = meta.story(() => (
  <ToggleGroup aria-label="Calls" variant="outline" defaultValue={["all"]}>
    <ToggleGroupItem value="all">All</ToggleGroupItem>
    <ToggleGroupItem value="missed">Missed</ToggleGroupItem>
  </ToggleGroup>
))

export const Sizes = meta.story(() => (
  <div className="flex flex-col gap-4">
    <ToggleGroup
      aria-label="Side"
      defaultValue={["top"]}
      variant="outline"
      size="sm"
    >
      <ToggleGroupItem value="top">Top</ToggleGroupItem>
      <ToggleGroupItem value="bottom">Bottom</ToggleGroupItem>
      <ToggleGroupItem value="left">Left</ToggleGroupItem>
      <ToggleGroupItem value="right">Right</ToggleGroupItem>
    </ToggleGroup>
    <ToggleGroup aria-label="Side" defaultValue={["top"]} variant="outline">
      <ToggleGroupItem value="top">Top</ToggleGroupItem>
      <ToggleGroupItem value="bottom">Bottom</ToggleGroupItem>
      <ToggleGroupItem value="left">Left</ToggleGroupItem>
      <ToggleGroupItem value="right">Right</ToggleGroupItem>
    </ToggleGroup>
  </div>
))

/** `spacing` is the room between the items, in steps of the spacing scale. */
export const Spacing = meta.story(() => (
  <ToggleGroup
    aria-label="Side"
    defaultValue={["top"]}
    variant="outline"
    size="sm"
    spacing={2}
  >
    <ToggleGroupItem value="top">Top</ToggleGroupItem>
    <ToggleGroupItem value="bottom">Bottom</ToggleGroupItem>
    <ToggleGroupItem value="left">Left</ToggleGroupItem>
    <ToggleGroupItem value="right">Right</ToggleGroupItem>
  </ToggleGroup>
))

/** Without room between them the items are one control. */
export const Joined = meta.story(() => (
  <ToggleGroup
    aria-label="Side"
    defaultValue={["top"]}
    variant="outline"
    spacing={0}
  >
    <ToggleGroupItem value="top">Top</ToggleGroupItem>
    <ToggleGroupItem value="bottom">Bottom</ToggleGroupItem>
    <ToggleGroupItem value="left">Left</ToggleGroupItem>
    <ToggleGroupItem value="right">Right</ToggleGroupItem>
  </ToggleGroup>
))

export const Vertical = meta.story(() => (
  <ToggleGroup
    aria-label="Text style"
    defaultValue={["bold", "italic"]}
    multiple
    orientation="vertical"
    spacing={1}
  >
    <ToggleGroupItem value="bold" aria-label="Bold">
      <BoldIcon />
    </ToggleGroupItem>
    <ToggleGroupItem value="italic" aria-label="Italic">
      <ItalicIcon />
    </ToggleGroupItem>
    <ToggleGroupItem value="underline" aria-label="Underline">
      <UnderlineIcon />
    </ToggleGroupItem>
  </ToggleGroup>
))

export const Disabled = meta.story(() => (
  <ToggleGroup aria-label="Text style" disabled>
    <ToggleGroupItem value="bold" aria-label="Bold">
      <BoldIcon />
    </ToggleGroupItem>
    <ToggleGroupItem value="italic" aria-label="Italic">
      <ItalicIcon />
    </ToggleGroupItem>
    <ToggleGroupItem value="underline" aria-label="Underline">
      <UnderlineIcon />
    </ToggleGroupItem>
  </ToggleGroup>
))

/** The value is the caller's: it is held in state, and the group says when it changes. */
export const FontWeightSelector = meta.story(() => {
  const [fontWeight, setFontWeight] = useState(["normal"])
  return (
    <Field className="max-w-xs">
      <FieldLabel>Font Weight</FieldLabel>
      <ToggleGroup
        aria-label="Font weight"
        value={fontWeight}
        onValueChange={setFontWeight}
        variant="outline"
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
          font-{fontWeight[0] ?? "normal"}
        </code>{" "}
        to set the font weight.
      </FieldDescription>
    </Field>
  )
})

export const Rtl = meta.story(() => (
  <ToggleGroup dir="rtl" lang="ar" variant="outline" defaultValue={["list"]}>
    <ToggleGroupItem value="list">قائمة</ToggleGroupItem>
    <ToggleGroupItem value="grid">شبكة</ToggleGroupItem>
    <ToggleGroupItem value="cards">بطاقات</ToggleGroupItem>
  </ToggleGroup>
))

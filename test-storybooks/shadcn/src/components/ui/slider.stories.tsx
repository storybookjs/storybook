import { Label } from "@/components/ui/label"
import { Slider } from "@/components/ui/slider"
import * as React from "react"

import preview from "#.storybook/preview"

/** An input where the user selects a value from within a given range. */
const meta = preview.meta({ title: "Components/Slider", component: Slider })

export const Demo = meta.story(() => (
  <Slider
    defaultValue={[75]}
    max={100}
    step={1}
    className="mx-auto w-full max-w-xs"
  />
))

/** Use an array with two values for a range slider. */
export const SliderRange = meta.story(() => (
  <Slider
    defaultValue={[25, 50]}
    max={100}
    step={5}
    className="mx-auto w-full max-w-xs"
  />
))

/** Use an array with multiple values for multiple thumbs. */
export const Multiple = meta.story(() => (
  <Slider
    defaultValue={[10, 20, 70]}
    max={100}
    step={10}
    className="mx-auto w-full max-w-xs"
  />
))

/** Use `orientation="vertical"` for a vertical slider. */
export const Vertical = meta.story(() => (
  <div className="mx-auto flex w-full max-w-xs items-center justify-center gap-6">
    <Slider
      defaultValue={[50]}
      max={100}
      step={1}
      orientation="vertical"
      className="h-40"
    />
    <Slider
      defaultValue={[25]}
      max={100}
      step={1}
      orientation="vertical"
      className="h-40"
    />
  </div>
))

export const Controlled = meta.story(() => {
  const [value, setValue] = React.useState([0.3, 0.7])

  return (
    <div className="mx-auto grid w-full max-w-xs gap-3">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="slider-demo-temperature">Temperature</Label>
        <span className="text-sm text-muted-foreground">
          {value.join(", ")}
        </span>
      </div>
      <Slider
        id="slider-demo-temperature"
        value={value}
        onValueChange={(value) => setValue(value as number[])}
        min={0}
        max={1}
        step={0.1}
      />
    </div>
  )
})

/** Use the `disabled` prop to disable the slider. */
export const Disabled = meta.story(() => (
  <Slider
    defaultValue={[50]}
    max={100}
    step={1}
    disabled
    className="mx-auto w-full max-w-xs"
  />
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <Slider
    defaultValue={[75]}
    max={100}
    step={1}
    className="mx-auto w-full max-w-xs"
    dir="rtl"
  />
))

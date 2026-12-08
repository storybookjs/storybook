import {
  type Translations,
  useTranslation,
} from "@/components/language-selector"
import { Label } from "@/components/ui/label"
import { Slider } from "@/components/ui/slider"
import * as React from "react"

import preview from "#.storybook/preview"

const meta = preview.meta({ title: "Components/Slider", component: Slider })

export const Demo = meta.story(() => (
  <Slider
    defaultValue={[75]}
    max={100}
    step={1}
    className="mx-auto w-full max-w-xs"
  />
))

export const SliderRange = meta.story(() => (
  <Slider
    defaultValue={[25, 50]}
    max={100}
    step={5}
    className="mx-auto w-full max-w-xs"
  />
))

export const Multiple = meta.story(() => (
  <Slider
    defaultValue={[10, 20, 70]}
    max={100}
    step={10}
    className="mx-auto w-full max-w-xs"
  />
))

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

export const Disabled = meta.story(() => (
  <Slider
    defaultValue={[50]}
    max={100}
    step={1}
    disabled
    className="mx-auto w-full max-w-xs"
  />
))

export const Rtl = meta.story(() => {
  const translations: Translations = {
    en: {
      dir: "ltr",
      values: {},
    },
    ar: {
      dir: "rtl",
      values: {},
    },
    he: {
      dir: "rtl",
      values: {},
    },
  }

  const { dir } = useTranslation(translations, "ar")

  return (
    <Slider
      defaultValue={[75]}
      max={100}
      step={1}
      className="mx-auto w-full max-w-xs"
      dir={dir}
    />
  )
})

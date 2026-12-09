import {
  Progress,
  ProgressLabel,
  ProgressValue,
} from "@/components/ui/progress"
import { Slider } from "@/components/ui/slider"
import * as React from "react"

import preview from "#.storybook/preview"

const meta = preview.meta({ title: "Components/Progress", component: Progress })

/** The bar moves when its value does: here from 13 to 66 after half a second. */
export const Demo = meta.story(() => {
  const [progress, setProgress] = React.useState(13)

  React.useEffect(() => {
    const timer = setTimeout(() => setProgress(66), 500)
    return () => clearTimeout(timer)
  }, [])

  return <Progress value={progress} className="w-[60%]" />
})

/** A label and the value, shown above the bar. */
export const Label = meta.story(() => (
  <Progress value={56} className="w-full max-w-sm">
    <ProgressLabel>Upload progress</ProgressLabel>
    <ProgressValue />
  </Progress>
))

/** The value is the caller's: a slider sets it. */
export const Controlled = meta.story(() => {
  const [value, setValue] = React.useState(50)

  return (
    <div className="flex w-full max-w-sm flex-col gap-4">
      <Progress value={value} className="w-full" />
      <Slider
        value={value}
        onValueChange={(value) => setValue(value as number)}
        min={0}
        max={100}
        step={1}
      />
    </div>
  )
})

export const Rtl = meta.story(() => (
  <Progress value={56} className="w-full max-w-sm" dir="rtl">
    <ProgressLabel>تقدم الرفع</ProgressLabel>
    <ProgressValue>
      {(value) => (
        <span className="ms-auto">
          {parseFloat(value ?? "0")
            .toString()
            .split("")
            .map(
              (digit) =>
                ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"][
                  parseInt(digit, 10)
                ]
            )
            .join("")}
          %
        </span>
      )}
    </ProgressValue>
  </Progress>
))

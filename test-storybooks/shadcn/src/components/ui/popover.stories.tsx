import { Button } from "@/components/ui/button"
import { DirectionProvider } from "@/components/ui/direction"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"

import preview from "#.storybook/preview"

const meta = preview.meta({ title: "Components/Popover", component: Popover })

export const Demo = meta.story({
  render: () => (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" />}>
        Open popover
      </PopoverTrigger>
      <PopoverContent className="w-80">
        <div className="grid gap-4">
          <div className="space-y-2">
            <h4 className="leading-none font-medium">Dimensions</h4>
            <p className="text-sm text-muted-foreground">
              Set the dimensions for the layer.
            </p>
          </div>
          <div className="grid gap-2">
            <div className="grid grid-cols-3 items-center gap-4">
              <Label htmlFor="width">Width</Label>
              <Input
                id="width"
                defaultValue="100%"
                className="col-span-2 h-8"
              />
            </div>
            <div className="grid grid-cols-3 items-center gap-4">
              <Label htmlFor="maxWidth">Max. width</Label>
              <Input
                id="maxWidth"
                defaultValue="300px"
                className="col-span-2 h-8"
              />
            </div>
            <div className="grid grid-cols-3 items-center gap-4">
              <Label htmlFor="height">Height</Label>
              <Input
                id="height"
                defaultValue="25px"
                className="col-span-2 h-8"
              />
            </div>
            <div className="grid grid-cols-3 items-center gap-4">
              <Label htmlFor="maxHeight">Max. height</Label>
              <Input
                id="maxHeight"
                defaultValue="none"
                className="col-span-2 h-8"
              />
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  ),
  play: async ({ canvas, userEvent }) =>
    userEvent.click(canvas.getByRole("button")),
})

export const Basic = meta.story({
  render: () => (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" className="w-fit" />}>
        Open Popover
      </PopoverTrigger>
      <PopoverContent align="start">
        <PopoverHeader>
          <PopoverTitle>Dimensions</PopoverTitle>
          <PopoverDescription>
            Set the dimensions for the layer.
          </PopoverDescription>
        </PopoverHeader>
      </PopoverContent>
    </Popover>
  ),
  play: async ({ canvas, userEvent }) =>
    userEvent.click(canvas.getByRole("button")),
})

export const Alignments = meta.story(() => (
  <div className="flex gap-6">
    <Popover>
      <PopoverTrigger render={<Button variant="outline" size="sm" />}>
        Start
      </PopoverTrigger>
      <PopoverContent align="start" className="w-40">
        Aligned to start
      </PopoverContent>
    </Popover>
    <Popover>
      <PopoverTrigger render={<Button variant="outline" size="sm" />}>
        Center
      </PopoverTrigger>
      <PopoverContent align="center" className="w-40">
        Aligned to center
      </PopoverContent>
    </Popover>
    <Popover>
      <PopoverTrigger render={<Button variant="outline" size="sm" />}>
        End
      </PopoverTrigger>
      <PopoverContent align="end" className="w-40">
        Aligned to end
      </PopoverContent>
    </Popover>
  </div>
))

export const Form = meta.story({
  render: () => (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" />}>
        Open Popover
      </PopoverTrigger>
      <PopoverContent className="w-64" align="start">
        <PopoverHeader>
          <PopoverTitle>Dimensions</PopoverTitle>
          <PopoverDescription>
            Set the dimensions for the layer.
          </PopoverDescription>
        </PopoverHeader>
        <FieldGroup className="gap-4">
          <Field orientation="horizontal">
            <FieldLabel htmlFor="width" className="w-1/2">
              Width
            </FieldLabel>
            <Input id="width" defaultValue="100%" />
          </Field>
          <Field orientation="horizontal">
            <FieldLabel htmlFor="height" className="w-1/2">
              Height
            </FieldLabel>
            <Input id="height" defaultValue="25px" />
          </Field>
        </FieldGroup>
      </PopoverContent>
    </Popover>
  ),
  play: async ({ canvas, userEvent }) =>
    userEvent.click(canvas.getByRole("button")),
})

/** Logical sides follow the text: `inline-start` is on the right here. */
export const Rtl = meta.story(() => (
  <DirectionProvider direction="rtl">
    <div dir="rtl" lang="ar" className="grid gap-4">
      <div className="flex flex-wrap justify-center gap-2">
        <Popover>
          <PopoverTrigger render={<Button variant="outline" />}>
            يسار
          </PopoverTrigger>
          <PopoverContent side="left" dir="rtl">
            <PopoverHeader>
              <PopoverTitle>الأبعاد</PopoverTitle>
              <PopoverDescription>تعيين الأبعاد للطبقة.</PopoverDescription>
            </PopoverHeader>
          </PopoverContent>
        </Popover>
        <Popover>
          <PopoverTrigger render={<Button variant="outline" />}>
            أعلى
          </PopoverTrigger>
          <PopoverContent side="top" dir="rtl">
            <PopoverHeader>
              <PopoverTitle>الأبعاد</PopoverTitle>
              <PopoverDescription>تعيين الأبعاد للطبقة.</PopoverDescription>
            </PopoverHeader>
          </PopoverContent>
        </Popover>
        <Popover>
          <PopoverTrigger render={<Button variant="outline" />}>
            أسفل
          </PopoverTrigger>
          <PopoverContent side="bottom" dir="rtl">
            <PopoverHeader>
              <PopoverTitle>الأبعاد</PopoverTitle>
              <PopoverDescription>تعيين الأبعاد للطبقة.</PopoverDescription>
            </PopoverHeader>
          </PopoverContent>
        </Popover>
        <Popover>
          <PopoverTrigger render={<Button variant="outline" />}>
            يمين
          </PopoverTrigger>
          <PopoverContent side="right" dir="rtl">
            <PopoverHeader>
              <PopoverTitle>الأبعاد</PopoverTitle>
              <PopoverDescription>تعيين الأبعاد للطبقة.</PopoverDescription>
            </PopoverHeader>
          </PopoverContent>
        </Popover>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Popover>
          <PopoverTrigger render={<Button variant="outline" />}>
            بداية السطر
          </PopoverTrigger>
          <PopoverContent side="inline-start" dir="rtl">
            <PopoverHeader>
              <PopoverTitle>الأبعاد</PopoverTitle>
              <PopoverDescription>تعيين الأبعاد للطبقة.</PopoverDescription>
            </PopoverHeader>
          </PopoverContent>
        </Popover>
        <Popover>
          <PopoverTrigger render={<Button variant="outline" />}>
            نهاية السطر
          </PopoverTrigger>
          <PopoverContent side="inline-end" dir="rtl">
            <PopoverHeader>
              <PopoverTitle>الأبعاد</PopoverTitle>
              <PopoverDescription>تعيين الأبعاد للطبقة.</PopoverDescription>
            </PopoverHeader>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  </DirectionProvider>
))

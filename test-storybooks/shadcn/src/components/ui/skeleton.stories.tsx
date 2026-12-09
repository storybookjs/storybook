import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

import preview from "#.storybook/preview"

/** Use to show a placeholder while content is loading. */
const meta = preview.meta({ title: "Components/Skeleton", component: Skeleton })

export const Demo = meta.story(() => (
  <div className="flex items-center gap-4">
    <Skeleton className="h-12 w-12 rounded-full" />
    <div className="space-y-2">
      <Skeleton className="h-4 w-[250px]" />
      <Skeleton className="h-4 w-[200px]" />
    </div>
  </div>
))

export const Avatar = meta.story(() => (
  <div className="flex w-fit items-center gap-4">
    <Skeleton className="size-10 shrink-0 rounded-full" />
    <div className="grid gap-2">
      <Skeleton className="h-4 w-[150px]" />
      <Skeleton className="h-4 w-[100px]" />
    </div>
  </div>
))

export const SkeletonCard = meta.story(() => (
  <Card className="w-full max-w-xs">
    <CardHeader>
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
    </CardHeader>
    <CardContent>
      <Skeleton className="aspect-video w-full" />
    </CardContent>
  </Card>
))

export const SkeletonText = meta.story(() => (
  <div className="flex w-full max-w-xs flex-col gap-2">
    <Skeleton className="h-4 w-full" />
    <Skeleton className="h-4 w-full" />
    <Skeleton className="h-4 w-3/4" />
  </div>
))

export const Form = meta.story(() => (
  <div className="flex w-full max-w-xs flex-col gap-7">
    <div className="flex flex-col gap-3">
      <Skeleton className="h-4 w-20" />
      <Skeleton className="h-8 w-full" />
    </div>
    <div className="flex flex-col gap-3">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-8 w-full" />
    </div>
    <Skeleton className="h-8 w-24" />
  </div>
))

export const Table = meta.story(() => (
  <div className="flex w-full max-w-sm flex-col gap-2">
    <div className="flex gap-4">
      <Skeleton className="h-4 flex-1" />
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-4 w-20" />
    </div>
    <div className="flex gap-4">
      <Skeleton className="h-4 flex-1" />
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-4 w-20" />
    </div>
    <div className="flex gap-4">
      <Skeleton className="h-4 flex-1" />
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-4 w-20" />
    </div>
    <div className="flex gap-4">
      <Skeleton className="h-4 flex-1" />
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-4 w-20" />
    </div>
    <div className="flex gap-4">
      <Skeleton className="h-4 flex-1" />
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-4 w-20" />
    </div>
  </div>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <div className="flex items-center gap-4" dir="rtl">
    <Skeleton className="h-12 w-12 rounded-full" />
    <div className="space-y-2">
      <Skeleton className="h-4 w-[250px]" />
      <Skeleton className="h-4 w-[200px]" />
    </div>
  </div>
))

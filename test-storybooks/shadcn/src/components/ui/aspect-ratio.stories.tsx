import { AspectRatio } from "@/components/ui/aspect-ratio"
import Image from "next/image"

import preview from "#.storybook/preview"

/** Displays content within a desired ratio. */
const meta = preview.meta({
  title: "Components/Aspect Ratio",
  component: AspectRatio,
})

export const Demo = meta.story(() => (
  <AspectRatio ratio={16 / 9} className="w-full max-w-sm rounded-lg bg-muted">
    <Image
      src="https://avatar.vercel.sh/shadcn1"
      alt="Photo"
      fill
      className="rounded-lg object-cover grayscale dark:brightness-20"
    />
  </AspectRatio>
))

/** A square aspect ratio component using the `ratio={1 / 1}` prop. This is useful for displaying images in a square format. */
export const Square = meta.story(() => (
  <AspectRatio
    ratio={1 / 1}
    className="w-full max-w-[12rem] rounded-lg bg-muted"
  >
    <Image
      src="https://avatar.vercel.sh/shadcn1"
      alt="Photo"
      fill
      className="rounded-lg object-cover grayscale dark:brightness-20"
    />
  </AspectRatio>
))

/** A portrait aspect ratio component using the `ratio={9 / 16}` prop. This is useful for displaying images in a portrait format. */
export const Portrait = meta.story(() => (
  <AspectRatio
    ratio={9 / 16}
    className="w-full max-w-[10rem] rounded-lg bg-muted"
  >
    <Image
      src="https://avatar.vercel.sh/shadcn1"
      alt="Photo"
      fill
      className="rounded-lg object-cover grayscale dark:brightness-20"
    />
  </AspectRatio>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <figure className="w-full max-w-sm" dir="rtl">
    <AspectRatio ratio={16 / 9} className="rounded-lg bg-muted">
      <Image
        src="https://avatar.vercel.sh/shadcn1"
        alt="Photo"
        fill
        className="rounded-lg object-cover grayscale dark:brightness-20"
      />
    </AspectRatio>
    <figcaption className="mt-2 text-center text-sm text-muted-foreground">
      منظر طبيعي جميل
    </figcaption>
  </figure>
))

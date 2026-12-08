import { AspectRatio } from "@/components/ui/aspect-ratio"
import Image from "next/image"

import preview from "#.storybook/preview"

const meta = preview.meta({
  title: "Components/Aspect Ratio",
  component: AspectRatio,
})

/** The box keeps its ratio at any width; the image fills it. */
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

export const Rtl = meta.story(() => (
  <figure dir="rtl" lang="ar" className="w-full max-w-sm">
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

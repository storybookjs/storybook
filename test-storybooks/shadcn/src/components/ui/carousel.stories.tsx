import { Card, CardContent } from "@/components/ui/card"
import {
  Carousel,
  type CarouselApi,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel"
import Autoplay from "embla-carousel-autoplay"
import { useEffect, useRef, useState } from "react"

import preview from "#.storybook/preview"

/** A carousel with motion and swipe built using Embla. */
const meta = preview.meta({
  title: "Components/Carousel",
  component: Carousel,
  // The previous and next buttons sit outside the carousel: room for them.
  decorators: [
    (Story) => (
      <div className="p-12">
        <Story />
      </div>
    ),
  ],
})

export const Demo = meta.story(() => (
  <Carousel className="w-full max-w-[12rem] sm:max-w-xs">
    <CarouselContent>
      <CarouselItem>
        <div className="p-1">
          <Card>
            <CardContent className="flex aspect-square items-center justify-center p-6">
              <span className="text-4xl font-semibold">1</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
      <CarouselItem>
        <div className="p-1">
          <Card>
            <CardContent className="flex aspect-square items-center justify-center p-6">
              <span className="text-4xl font-semibold">2</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
      <CarouselItem>
        <div className="p-1">
          <Card>
            <CardContent className="flex aspect-square items-center justify-center p-6">
              <span className="text-4xl font-semibold">3</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
      <CarouselItem>
        <div className="p-1">
          <Card>
            <CardContent className="flex aspect-square items-center justify-center p-6">
              <span className="text-4xl font-semibold">4</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
      <CarouselItem>
        <div className="p-1">
          <Card>
            <CardContent className="flex aspect-square items-center justify-center p-6">
              <span className="text-4xl font-semibold">5</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
    </CarouselContent>
    <CarouselPrevious />
    <CarouselNext />
  </Carousel>
))

/**
 * To set the size of the items, you can use the `basis` utility class on the `<CarouselItem />`.
 *
 * ```tsx showLineNumbers {4-6}
 * // 33% of the carousel width.
 * <Carousel>
 *   <CarouselContent>
 *     <CarouselItem className="basis-1/3">...</CarouselItem>
 *     <CarouselItem className="basis-1/3">...</CarouselItem>
 *     <CarouselItem className="basis-1/3">...</CarouselItem>
 *   </CarouselContent>
 * </Carousel>
 * ```
 *
 * ```tsx showLineNumbers {4-6}
 * // 50% on small screens and 33% on larger screens.
 * <Carousel>
 *   <CarouselContent>
 *     <CarouselItem className="md:basis-1/2 lg:basis-1/3">...</CarouselItem>
 *     <CarouselItem className="md:basis-1/2 lg:basis-1/3">...</CarouselItem>
 *     <CarouselItem className="md:basis-1/2 lg:basis-1/3">...</CarouselItem>
 *   </CarouselContent>
 * </Carousel>
 * ```
 */
export const Size = meta.story(() => (
  <Carousel
    opts={{ align: "start" }}
    className="w-full max-w-[12rem] sm:max-w-xs md:max-w-sm"
  >
    <CarouselContent>
      <CarouselItem className="basis-1/2 lg:basis-1/3">
        <div className="p-1">
          <Card>
            <CardContent className="flex aspect-square items-center justify-center p-6">
              <span className="text-3xl font-semibold">1</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
      <CarouselItem className="basis-1/2 lg:basis-1/3">
        <div className="p-1">
          <Card>
            <CardContent className="flex aspect-square items-center justify-center p-6">
              <span className="text-3xl font-semibold">2</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
      <CarouselItem className="basis-1/2 lg:basis-1/3">
        <div className="p-1">
          <Card>
            <CardContent className="flex aspect-square items-center justify-center p-6">
              <span className="text-3xl font-semibold">3</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
      <CarouselItem className="basis-1/2 lg:basis-1/3">
        <div className="p-1">
          <Card>
            <CardContent className="flex aspect-square items-center justify-center p-6">
              <span className="text-3xl font-semibold">4</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
      <CarouselItem className="basis-1/2 lg:basis-1/3">
        <div className="p-1">
          <Card>
            <CardContent className="flex aspect-square items-center justify-center p-6">
              <span className="text-3xl font-semibold">5</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
    </CarouselContent>
    <CarouselPrevious />
    <CarouselNext />
  </Carousel>
))

/**
 * To set the spacing between the items, we use a `pl-[VALUE]` utility on the `<CarouselItem />` and a negative `-ml-[VALUE]` on the `<CarouselContent />`.
 *
 * ```tsx showLineNumbers /-ml-4/ /pl-4/
 * <Carousel>
 *   <CarouselContent className="-ml-4">
 *     <CarouselItem className="pl-4">...</CarouselItem>
 *     <CarouselItem className="pl-4">...</CarouselItem>
 *     <CarouselItem className="pl-4">...</CarouselItem>
 *   </CarouselContent>
 * </Carousel>
 * ```
 *
 * ```tsx showLineNumbers /-ml-2/ /pl-2/ /md:-ml-4/ /md:pl-4/
 * <Carousel>
 *   <CarouselContent className="-ml-2 md:-ml-4">
 *     <CarouselItem className="pl-2 md:pl-4">...</CarouselItem>
 *     <CarouselItem className="pl-2 md:pl-4">...</CarouselItem>
 *     <CarouselItem className="pl-2 md:pl-4">...</CarouselItem>
 *   </CarouselContent>
 * </Carousel>
 * ```
 */
export const Spacing = meta.story(() => (
  <Carousel className="w-full max-w-[12rem] sm:max-w-xs md:max-w-sm">
    <CarouselContent className="-ml-1">
      <CarouselItem className="basis-1/2 pl-1 lg:basis-1/3">
        <div className="p-1">
          <Card>
            <CardContent className="flex aspect-square items-center justify-center p-6">
              <span className="text-2xl font-semibold">1</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
      <CarouselItem className="basis-1/2 pl-1 lg:basis-1/3">
        <div className="p-1">
          <Card>
            <CardContent className="flex aspect-square items-center justify-center p-6">
              <span className="text-2xl font-semibold">2</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
      <CarouselItem className="basis-1/2 pl-1 lg:basis-1/3">
        <div className="p-1">
          <Card>
            <CardContent className="flex aspect-square items-center justify-center p-6">
              <span className="text-2xl font-semibold">3</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
      <CarouselItem className="basis-1/2 pl-1 lg:basis-1/3">
        <div className="p-1">
          <Card>
            <CardContent className="flex aspect-square items-center justify-center p-6">
              <span className="text-2xl font-semibold">4</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
      <CarouselItem className="basis-1/2 pl-1 lg:basis-1/3">
        <div className="p-1">
          <Card>
            <CardContent className="flex aspect-square items-center justify-center p-6">
              <span className="text-2xl font-semibold">5</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
    </CarouselContent>
    <CarouselPrevious />
    <CarouselNext />
  </Carousel>
))

/**
 * Use the `orientation` prop to set the orientation of the carousel.
 *
 * ```tsx showLineNumbers /vertical | horizontal/
 * <Carousel orientation="vertical | horizontal">
 *   <CarouselContent>
 *     <CarouselItem>...</CarouselItem>
 *     <CarouselItem>...</CarouselItem>
 *     <CarouselItem>...</CarouselItem>
 *   </CarouselContent>
 * </Carousel>
 * ```
 */
export const Orientation = meta.story(() => (
  <Carousel
    opts={{ align: "start" }}
    orientation="vertical"
    className="w-full max-w-xs"
  >
    <CarouselContent className="-mt-1 h-[270px]">
      <CarouselItem className="basis-1/2 pt-1">
        <div className="p-1">
          <Card>
            <CardContent className="flex items-center justify-center p-6">
              <span className="text-3xl font-semibold">1</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
      <CarouselItem className="basis-1/2 pt-1">
        <div className="p-1">
          <Card>
            <CardContent className="flex items-center justify-center p-6">
              <span className="text-3xl font-semibold">2</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
      <CarouselItem className="basis-1/2 pt-1">
        <div className="p-1">
          <Card>
            <CardContent className="flex items-center justify-center p-6">
              <span className="text-3xl font-semibold">3</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
      <CarouselItem className="basis-1/2 pt-1">
        <div className="p-1">
          <Card>
            <CardContent className="flex items-center justify-center p-6">
              <span className="text-3xl font-semibold">4</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
      <CarouselItem className="basis-1/2 pt-1">
        <div className="p-1">
          <Card>
            <CardContent className="flex items-center justify-center p-6">
              <span className="text-3xl font-semibold">5</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
    </CarouselContent>
    <CarouselPrevious />
    <CarouselNext />
  </Carousel>
))

/**
 * Use a state and the `setApi` prop to get an instance of the carousel API.
 *
 * ```tsx showLineNumbers {1,4,22}
 * import { type CarouselApi } from "@/components/ui/carousel"
 *
 * export function Example() {
 *   const [api, setApi] = React.useState<CarouselApi>()
 *   const [current, setCurrent] = React.useState(0)
 *   const [count, setCount] = React.useState(0)
 *
 *   React.useEffect(() => {
 *     if (!api) {
 *       return
 *     }
 *
 *     setCount(api.scrollSnapList().length)
 *     setCurrent(api.selectedScrollSnap() + 1)
 *
 *     api.on("select", () => {
 *       setCurrent(api.selectedScrollSnap() + 1)
 *     })
 *   }, [api])
 *
 *   return (
 *     <Carousel setApi={setApi}>
 *       <CarouselContent>
 *         <CarouselItem>...</CarouselItem>
 *         <CarouselItem>...</CarouselItem>
 *         <CarouselItem>...</CarouselItem>
 *       </CarouselContent>
 *     </Carousel>
 *   )
 * }
 * ```
 */
export const Api = meta.story(() => {
  const [api, setApi] = useState<CarouselApi>()
  const [current, setCurrent] = useState(0)
  const [count, setCount] = useState(0)

  useEffect(() => {
    if (!api) {
      return
    }
    setCount(api.scrollSnapList().length)
    setCurrent(api.selectedScrollSnap() + 1)
    api.on("select", () => {
      setCurrent(api.selectedScrollSnap() + 1)
    })
  }, [api])

  return (
    <div className="mx-auto max-w-[10rem] sm:max-w-xs">
      <Carousel setApi={setApi} className="w-full max-w-xs">
        <CarouselContent>
          <CarouselItem>
            <Card className="m-px">
              <CardContent className="flex aspect-square items-center justify-center p-6">
                <span className="text-4xl font-semibold">1</span>
              </CardContent>
            </Card>
          </CarouselItem>
          <CarouselItem>
            <Card className="m-px">
              <CardContent className="flex aspect-square items-center justify-center p-6">
                <span className="text-4xl font-semibold">2</span>
              </CardContent>
            </Card>
          </CarouselItem>
          <CarouselItem>
            <Card className="m-px">
              <CardContent className="flex aspect-square items-center justify-center p-6">
                <span className="text-4xl font-semibold">3</span>
              </CardContent>
            </Card>
          </CarouselItem>
          <CarouselItem>
            <Card className="m-px">
              <CardContent className="flex aspect-square items-center justify-center p-6">
                <span className="text-4xl font-semibold">4</span>
              </CardContent>
            </Card>
          </CarouselItem>
          <CarouselItem>
            <Card className="m-px">
              <CardContent className="flex aspect-square items-center justify-center p-6">
                <span className="text-4xl font-semibold">5</span>
              </CardContent>
            </Card>
          </CarouselItem>
        </CarouselContent>
        <CarouselPrevious />
        <CarouselNext />
      </Carousel>
      <div className="py-2 text-center text-sm text-muted-foreground">
        Slide {current} of {count}
      </div>
    </div>
  )
})

/**
 * You can use the `plugins` prop to add plugins to the carousel.
 *
 * ```ts showLineNumbers {1,6-10}
 * import Autoplay from "embla-carousel-autoplay"
 *
 * export function Example() {
 *   return (
 *     <Carousel
 *       plugins={[
 *         Autoplay({
 *           delay: 2000,
 *         }),
 *       ]}
 *     >
 *       // ...
 *     </Carousel>
 *   )
 * }
 * ```
 */
export const Plugin = meta.story(() => {
  const plugin = useRef(Autoplay({ delay: 2000, stopOnInteraction: true }))
  return (
    <Carousel
      plugins={[plugin.current]}
      className="w-full max-w-[10rem] sm:max-w-xs"
      onMouseEnter={plugin.current.stop}
      onMouseLeave={plugin.current.reset}
    >
      <CarouselContent>
        <CarouselItem>
          <div className="p-1">
            <Card>
              <CardContent className="flex aspect-square items-center justify-center p-6">
                <span className="text-4xl font-semibold">1</span>
              </CardContent>
            </Card>
          </div>
        </CarouselItem>
        <CarouselItem>
          <div className="p-1">
            <Card>
              <CardContent className="flex aspect-square items-center justify-center p-6">
                <span className="text-4xl font-semibold">2</span>
              </CardContent>
            </Card>
          </div>
        </CarouselItem>
        <CarouselItem>
          <div className="p-1">
            <Card>
              <CardContent className="flex aspect-square items-center justify-center p-6">
                <span className="text-4xl font-semibold">3</span>
              </CardContent>
            </Card>
          </div>
        </CarouselItem>
        <CarouselItem>
          <div className="p-1">
            <Card>
              <CardContent className="flex aspect-square items-center justify-center p-6">
                <span className="text-4xl font-semibold">4</span>
              </CardContent>
            </Card>
          </div>
        </CarouselItem>
        <CarouselItem>
          <div className="p-1">
            <Card>
              <CardContent className="flex aspect-square items-center justify-center p-6">
                <span className="text-4xl font-semibold">5</span>
              </CardContent>
            </Card>
          </div>
        </CarouselItem>
      </CarouselContent>
      <CarouselPrevious />
      <CarouselNext />
    </Carousel>
  )
})

/**
 * To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl).
 *
 * When localizing the carousel for RTL languages, you need to set the `direction` option in the `opts` prop to match the text direction. This ensures the carousel scrolls in the correct direction.
 *
 * ```tsx showLineNumbers {2-5}
 * <Carousel
 *   dir={dir}
 *   opts={{
 *     direction: dir,
 *   }}
 * >
 *   <CarouselContent>
 *     <CarouselItem>...</CarouselItem>
 *     <CarouselItem>...</CarouselItem>
 *     <CarouselItem>...</CarouselItem>
 *   </CarouselContent>
 *   <CarouselPrevious className="rtl:rotate-180" />
 *   <CarouselNext className="rtl:rotate-180" />
 * </Carousel>
 * ```
 *
 * The `direction` option accepts `"ltr"` or `"rtl"` and should match the `dir` prop value. You may also want to rotate the navigation buttons using the `rtl:rotate-180` class to ensure they point in the correct direction.
 */
export const Rtl = meta.story(() => (
  <Carousel
    dir="rtl"
    className="w-full max-w-[12rem] sm:max-w-xs"
    opts={{ direction: "rtl" }}
  >
    <CarouselContent>
      <CarouselItem>
        <div className="p-1">
          <Card>
            <CardContent className="flex aspect-square items-center justify-center p-6">
              <span className="text-4xl font-semibold">١</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
      <CarouselItem>
        <div className="p-1">
          <Card>
            <CardContent className="flex aspect-square items-center justify-center p-6">
              <span className="text-4xl font-semibold">٢</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
      <CarouselItem>
        <div className="p-1">
          <Card>
            <CardContent className="flex aspect-square items-center justify-center p-6">
              <span className="text-4xl font-semibold">٣</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
      <CarouselItem>
        <div className="p-1">
          <Card>
            <CardContent className="flex aspect-square items-center justify-center p-6">
              <span className="text-4xl font-semibold">٤</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
      <CarouselItem>
        <div className="p-1">
          <Card>
            <CardContent className="flex aspect-square items-center justify-center p-6">
              <span className="text-4xl font-semibold">٥</span>
            </CardContent>
          </Card>
        </div>
      </CarouselItem>
    </CarouselContent>
    <CarouselPrevious />
    <CarouselNext />
  </Carousel>
))

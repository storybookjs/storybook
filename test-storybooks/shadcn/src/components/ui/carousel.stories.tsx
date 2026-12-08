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

const meta = preview.meta({ title: "Components/Carousel", component: Carousel })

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

/** The `basis` class on an item is its size: here half, and a third on large screens. */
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

/** Room between the items: `pl-*` on each item, and as much `-ml-*` on the content. */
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

/** `setApi` hands over the carousel's API: here it says which slide is shown. */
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

/** `plugins` adds Embla plugins: Autoplay here, which stops while the pointer is on it. */
export const CarouselPlugin = meta.story(() => {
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

/** Embla is told the direction too: `opts={{ direction: "rtl" }}`. */
export const Rtl = meta.story(() => (
  <Carousel
    dir="rtl"
    lang="ar"
    opts={{ direction: "rtl" }}
    className="w-full max-w-[12rem] sm:max-w-xs"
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

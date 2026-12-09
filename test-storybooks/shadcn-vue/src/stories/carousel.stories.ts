import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { watchOnce } from '@vueuse/core';
import Autoplay from 'embla-carousel-autoplay';
import { ref } from 'vue';
import { Card, CardContent } from '@/components/ui/card';
import {
  Carousel,
  type CarouselApi,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@/components/ui/carousel';

/** A carousel with motion and swipe built using Embla. */
const meta = {
  title: 'Components/Carousel',
  component: Carousel,
} satisfies Meta<typeof Carousel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: {
      Card,
      CardContent,
      Carousel,
      CarouselContent,
      CarouselItem,
      CarouselNext,
      CarouselPrevious,
    },
    template: `
      <Carousel class="w-full max-w-xs">
        <CarouselContent>
          <CarouselItem>
            <div class="p-1">
              <Card>
                <CardContent class="flex aspect-square items-center justify-center p-6">
                  <span class="text-4xl font-semibold">1</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
          <CarouselItem>
            <div class="p-1">
              <Card>
                <CardContent class="flex aspect-square items-center justify-center p-6">
                  <span class="text-4xl font-semibold">2</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
          <CarouselItem>
            <div class="p-1">
              <Card>
                <CardContent class="flex aspect-square items-center justify-center p-6">
                  <span class="text-4xl font-semibold">3</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
          <CarouselItem>
            <div class="p-1">
              <Card>
                <CardContent class="flex aspect-square items-center justify-center p-6">
                  <span class="text-4xl font-semibold">4</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
          <CarouselItem>
            <div class="p-1">
              <Card>
                <CardContent class="flex aspect-square items-center justify-center p-6">
                  <span class="text-4xl font-semibold">5</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
        </CarouselContent>
        <CarouselPrevious />
        <CarouselNext />
      </Carousel>`,
  }),
};

/**
 * To set the size of the items, you can use the `basis` utility class on the `<CarouselItem />`.
 *
 * ```vue showLineNumbers {5-7}
 * // 33% of the carousel width.
 * <template>
 *   <Carousel>
 *     <CarouselContent>
 *       <CarouselItem class="basis-1/3">
 *         ...
 *       </CarouselItem>
 *       <CarouselItem class="basis-1/3">
 *         ...
 *       </CarouselItem>
 *       <CarouselItem class="basis-1/3">
 *         ...
 *       </CarouselItem>
 *     </CarouselContent>
 *   </Carousel>
 * </template>
 * ```
 *
 * ```vue showLineNumbers {5-7}
 * // 50% on small screens and 33% on larger screens.
 * <template>
 *   <Carousel>
 *     <CarouselContent>
 *       <CarouselItem class="md:basis-1/2 lg:basis-1/3">
 *         ...
 *       </CarouselItem>
 *       <CarouselItem class="md:basis-1/2 lg:basis-1/3">
 *         ...
 *       </CarouselItem>
 *       <CarouselItem class="md:basis-1/2 lg:basis-1/3">
 *         ...
 *       </CarouselItem>
 *     </CarouselContent>
 *   </Carousel>
 * </template>
 * ```
 */
export const Sizes: Story = {
  render: () => ({
    components: {
      Card,
      CardContent,
      Carousel,
      CarouselContent,
      CarouselItem,
      CarouselNext,
      CarouselPrevious,
    },
    template: `
      <Carousel
        class="relative w-full max-w-xs"
        :opts="{
          align: 'start',
        }"
      >
        <CarouselContent>
          <CarouselItem class="md:basis-1/2 lg:basis-1/3">
            <div class="p-1">
              <Card>
                <CardContent class="flex aspect-square items-center justify-center p-6">
                  <span class="text-3xl font-semibold">1</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
          <CarouselItem class="md:basis-1/2 lg:basis-1/3">
            <div class="p-1">
              <Card>
                <CardContent class="flex aspect-square items-center justify-center p-6">
                  <span class="text-3xl font-semibold">2</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
          <CarouselItem class="md:basis-1/2 lg:basis-1/3">
            <div class="p-1">
              <Card>
                <CardContent class="flex aspect-square items-center justify-center p-6">
                  <span class="text-3xl font-semibold">3</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
          <CarouselItem class="md:basis-1/2 lg:basis-1/3">
            <div class="p-1">
              <Card>
                <CardContent class="flex aspect-square items-center justify-center p-6">
                  <span class="text-3xl font-semibold">4</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
          <CarouselItem class="md:basis-1/2 lg:basis-1/3">
            <div class="p-1">
              <Card>
                <CardContent class="flex aspect-square items-center justify-center p-6">
                  <span class="text-3xl font-semibold">5</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
        </CarouselContent>
        <CarouselPrevious />
        <CarouselNext />
      </Carousel>`,
  }),
};

/**
 * To set the spacing between the items, we use a `pl-[VALUE]` utility on the `<CarouselItem />` and a negative `-ml-[VALUE]` on the `<CarouselContent />`.
 *
 *   **Why:** I tried to use the `gap` property or a `grid` layout on the `
 *   <CarouselContent />` but it required a lot of math and mental effort to get the
 *   spacing right. I found `pl-[VALUE]` and `-ml-[VALUE]` utilities much easier to
 *   use.
 *
 * You can always adjust this in your own project if you need to.
 *
 * ```vue showLineNumbers /-ml-4/ /pl-4/
 * <template>
 *   <Carousel>
 *     <CarouselContent class="-ml-4">
 *       <CarouselItem class="pl-4">
 *         ...
 *       </CarouselItem>
 *       <CarouselItem class="pl-4">
 *         ...
 *       </CarouselItem>
 *       <CarouselItem class="pl-4">
 *         ...
 *       </CarouselItem>
 *     </CarouselContent>
 *   </Carousel>
 * </template>
 * ```
 *
 * ```vue showLineNumbers /-ml-2/ /pl-2/ /md:-ml-4/ /md:pl-4/
 * <template>
 *   <Carousel>
 *     <CarouselContent class="-ml-2 md:-ml-4">
 *       <CarouselItem class="pl-2 md:pl-4">
 *         ...
 *       </CarouselItem>
 *       <CarouselItem class="pl-2 md:pl-4">
 *         ...
 *       </CarouselItem>
 *       <CarouselItem class="pl-2 md:pl-4">
 *         ...
 *       </CarouselItem>
 *     </CarouselContent>
 *   </Carousel>
 * </template>
 * ```
 */
export const Spacing: Story = {
  render: () => ({
    components: {
      Card,
      CardContent,
      Carousel,
      CarouselContent,
      CarouselItem,
      CarouselNext,
      CarouselPrevious,
    },
    template: `
      <Carousel
        class="w-full max-w-sm"
        :opts="{
          align: 'start',
        }"
      >
        <CarouselContent class="-ml-1">
          <CarouselItem class="pl-1 md:basis-1/2 lg:basis-1/3">
            <div class="p-1">
              <Card>
                <CardContent class="flex aspect-square items-center justify-center p-6">
                  <span class="text-2xl font-semibold">1</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
          <CarouselItem class="pl-1 md:basis-1/2 lg:basis-1/3">
            <div class="p-1">
              <Card>
                <CardContent class="flex aspect-square items-center justify-center p-6">
                  <span class="text-2xl font-semibold">2</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
          <CarouselItem class="pl-1 md:basis-1/2 lg:basis-1/3">
            <div class="p-1">
              <Card>
                <CardContent class="flex aspect-square items-center justify-center p-6">
                  <span class="text-2xl font-semibold">3</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
          <CarouselItem class="pl-1 md:basis-1/2 lg:basis-1/3">
            <div class="p-1">
              <Card>
                <CardContent class="flex aspect-square items-center justify-center p-6">
                  <span class="text-2xl font-semibold">4</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
          <CarouselItem class="pl-1 md:basis-1/2 lg:basis-1/3">
            <div class="p-1">
              <Card>
                <CardContent class="flex aspect-square items-center justify-center p-6">
                  <span class="text-2xl font-semibold">5</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
        </CarouselContent>
        <CarouselPrevious />
        <CarouselNext />
      </Carousel>`,
  }),
};

/**
 * Use the `orientation` prop to set the orientation of the carousel.
 *
 * ```vue
 * <Carousel orientation="vertical | horizontal">
 *   ...
 * </Carousel>
 * ```
 */
export const Orientation: Story = {
  render: () => ({
    components: {
      Card,
      CardContent,
      Carousel,
      CarouselContent,
      CarouselItem,
      CarouselNext,
      CarouselPrevious,
    },
    template: `
      <Carousel
        orientation="vertical"
        class="relative w-full max-w-xs"
        :opts="{
          align: 'start',
        }"
      >
        <CarouselContent class="-mt-1 h-[200px]">
          <CarouselItem class="p-1 md:basis-1/2">
            <div class="p-1">
              <Card>
                <CardContent class="flex items-center justify-center p-6">
                  <span class="text-3xl font-semibold">1</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
          <CarouselItem class="p-1 md:basis-1/2">
            <div class="p-1">
              <Card>
                <CardContent class="flex items-center justify-center p-6">
                  <span class="text-3xl font-semibold">2</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
          <CarouselItem class="p-1 md:basis-1/2">
            <div class="p-1">
              <Card>
                <CardContent class="flex items-center justify-center p-6">
                  <span class="text-3xl font-semibold">3</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
          <CarouselItem class="p-1 md:basis-1/2">
            <div class="p-1">
              <Card>
                <CardContent class="flex items-center justify-center p-6">
                  <span class="text-3xl font-semibold">4</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
          <CarouselItem class="p-1 md:basis-1/2">
            <div class="p-1">
              <Card>
                <CardContent class="flex items-center justify-center p-6">
                  <span class="text-3xl font-semibold">5</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
        </CarouselContent>
        <CarouselPrevious />
        <CarouselNext />
      </Carousel>`,
  }),
};

/**
 * Use the `@init-api` emit method on `<Carousel />` component to set the instance of the API.
 */
export const Method1: Story = {
  render: () => ({
    components: {
      Card,
      CardContent,
      Carousel,
      CarouselContent,
      CarouselItem,
      CarouselNext,
      CarouselPrevious,
    },
    setup() {
      const api = ref<CarouselApi>();
      const totalCount = ref(0);
      const current = ref(0);

      function setApi(val: CarouselApi) {
        api.value = val;
      }

      watchOnce(api, (api) => {
        if (!api) return;

        totalCount.value = api.scrollSnapList().length;
        current.value = api.selectedScrollSnap() + 1;

        api.on('select', () => {
          current.value = api.selectedScrollSnap() + 1;
        });
      });

      return { totalCount, current, setApi };
    },
    template: `
      <div class="w-full sm:w-auto">
        <Carousel class="relative w-full max-w-xs" @init-api="setApi">
          <CarouselContent>
            <CarouselItem>
              <div class="p-1">
                <Card>
                  <CardContent class="flex aspect-square items-center justify-center p-6">
                    <span class="text-4xl font-semibold">1</span>
                  </CardContent>
                </Card>
              </div>
            </CarouselItem>
            <CarouselItem>
              <div class="p-1">
                <Card>
                  <CardContent class="flex aspect-square items-center justify-center p-6">
                    <span class="text-4xl font-semibold">2</span>
                  </CardContent>
                </Card>
              </div>
            </CarouselItem>
            <CarouselItem>
              <div class="p-1">
                <Card>
                  <CardContent class="flex aspect-square items-center justify-center p-6">
                    <span class="text-4xl font-semibold">3</span>
                  </CardContent>
                </Card>
              </div>
            </CarouselItem>
            <CarouselItem>
              <div class="p-1">
                <Card>
                  <CardContent class="flex aspect-square items-center justify-center p-6">
                    <span class="text-4xl font-semibold">4</span>
                  </CardContent>
                </Card>
              </div>
            </CarouselItem>
            <CarouselItem>
              <div class="p-1">
                <Card>
                  <CardContent class="flex aspect-square items-center justify-center p-6">
                    <span class="text-4xl font-semibold">5</span>
                  </CardContent>
                </Card>
              </div>
            </CarouselItem>
          </CarouselContent>
          <CarouselPrevious />
          <CarouselNext />
        </Carousel>

        <div class="py-2 text-center text-sm text-muted-foreground">
          Slide {{ current }} of {{ totalCount }}
        </div>
      </div>`,
  }),
};

/**
 * You can use the `plugins` prop to add plugins to the carousel.
 *
 * ```bash
 * npm install embla-carousel-autoplay
 * ```
 *
 * ```vue showLineNumbers {2,8-10}
 * <script setup lang="ts">
 * import Autoplay from 'embla-carousel-autoplay'
 * </script>
 *
 * <template>
 *   <Carousel
 *     class="w-full max-w-xs"
 *     :plugins="[Autoplay({
 *       delay: 2000,
 *     })]"
 *   >
 *     ...
 *   </Carousel>
 * </template>
 * ```
 *
 * See the [Embla Carousel docs](https://www.embla-carousel.com/api/plugins/) for more information on using plugins.
 */
export const Plugins: Story = {
  render: () => ({
    components: {
      Card,
      CardContent,
      Carousel,
      CarouselContent,
      CarouselItem,
      CarouselNext,
      CarouselPrevious,
    },
    setup() {
      const plugin = Autoplay({
        delay: 2000,
        stopOnMouseEnter: true,
        stopOnInteraction: false,
      });

      return { plugin };
    },
    template: `
      <Carousel
        class="relative w-full max-w-xs"
        :plugins="[plugin]"
        @mouseenter="plugin.stop"
        @mouseleave="[plugin.reset(), plugin.play(), console.log('Running')];"
      >
        <CarouselContent>
          <CarouselItem>
            <div class="p-1">
              <Card>
                <CardContent class="flex aspect-square items-center justify-center p-6">
                  <span class="text-4xl font-semibold">1</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
          <CarouselItem>
            <div class="p-1">
              <Card>
                <CardContent class="flex aspect-square items-center justify-center p-6">
                  <span class="text-4xl font-semibold">2</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
          <CarouselItem>
            <div class="p-1">
              <Card>
                <CardContent class="flex aspect-square items-center justify-center p-6">
                  <span class="text-4xl font-semibold">3</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
          <CarouselItem>
            <div class="p-1">
              <Card>
                <CardContent class="flex aspect-square items-center justify-center p-6">
                  <span class="text-4xl font-semibold">4</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
          <CarouselItem>
            <div class="p-1">
              <Card>
                <CardContent class="flex aspect-square items-center justify-center p-6">
                  <span class="text-4xl font-semibold">5</span>
                </CardContent>
              </Card>
            </div>
          </CarouselItem>
        </CarouselContent>
        <CarouselPrevious />
        <CarouselNext />
      </Carousel>`,
  }),
};

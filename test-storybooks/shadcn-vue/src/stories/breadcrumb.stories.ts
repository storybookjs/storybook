import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { ChevronDownIcon, SlashIcon } from '@lucide/vue';
import { useMediaQuery } from '@vueuse/core';
import { ref } from 'vue';
import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { NuxtLink } from '@/lib/nuxt-components';

/** Displays the path to the current resource using a hierarchy of links. */
const meta = {
  title: 'Components/Breadcrumb',
  component: Breadcrumb,
} satisfies Meta<typeof Breadcrumb>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: {
      Breadcrumb,
      BreadcrumbEllipsis,
      BreadcrumbItem,
      BreadcrumbLink,
      BreadcrumbList,
      BreadcrumbPage,
      BreadcrumbSeparator,
      DropdownMenu,
      DropdownMenuContent,
      DropdownMenuItem,
      DropdownMenuTrigger,
    },
    template: `
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink href="/">
              Home
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <DropdownMenu>
              <DropdownMenuTrigger class="flex items-center gap-1">
                <BreadcrumbEllipsis class="h-4 w-4" />
                <span class="sr-only">Toggle menu</span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem>Documentation</DropdownMenuItem>
                <DropdownMenuItem>Themes</DropdownMenuItem>
                <DropdownMenuItem>GitHub</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbLink href="/docs/components">
              Components
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Breadcrumb</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>`,
  }),
};

/**
 * Use a custom component as `children` for `<BreadcrumbSeparator />` to create a custom separator.
 *
 * ```vue showLineNumbers {2,12-14}
 * <script setup lang="ts">
 * import { SlashIcon } from '@lucide/vue'
 * // ...
 * </script>
 *
 * <template>
 *   <Breadcrumb>
 *     <BreadcrumbList>
 *       <BreadcrumbItem>
 *         <BreadcrumbLink href="/">
 *           Home
 *         </BreadcrumbLink>
 *       </BreadcrumbItem>
 *       <BreadcrumbSeparator>
 *         <SlashIcon />
 *       </BreadcrumbSeparator>
 *       <BreadcrumbItem>
 *         <BreadcrumbLink href="/components">
 *           Components
 *         </BreadcrumbLink>
 *       </BreadcrumbItem>
 *     </BreadcrumbList>
 *   </Breadcrumb>
 * </template>
 * ```
 *
 * ----
 */
export const CustomSeparator: Story = {
  name: 'Custom separator',
  render: () => ({
    components: {
      SlashIcon,
      Breadcrumb,
      BreadcrumbItem,
      BreadcrumbLink,
      BreadcrumbList,
      BreadcrumbPage,
      BreadcrumbSeparator,
    },
    template: `
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink as-child>
              <a href="/">Home</a>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator>
            <SlashIcon />
          </BreadcrumbSeparator>
          <BreadcrumbItem>
            <BreadcrumbLink as-child>
              <a href="/docs/components">Components</a>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator>
            <SlashIcon />
          </BreadcrumbSeparator>
          <BreadcrumbItem>
            <BreadcrumbPage>Breadcrumb</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>`,
  }),
};

/**
 * You can compose `<BreadcrumbItem />` with a `<DropdownMenu />` to create a dropdown in the breadcrumb.
 *
 * ```vue showLineNumbers {2-7,13-22}
 * <script setup lang="ts">
 * import {
 *   DropdownMenu,
 *   DropdownMenuContent,
 *   DropdownMenuItem,
 *   DropdownMenuTrigger,
 * } from "@/components/ui/dropdown-menu"
 * //...
 * </script>
 *
 * <template>
 *   <BreadcrumbItem>
 *     <DropdownMenu>
 *       <DropdownMenuTrigger>
 *         Components
 *       </DropdownMenuTrigger>
 *       <DropdownMenuContent align="start">
 *         <DropdownMenuItem>Documentation</DropdownMenuItem>
 *         <DropdownMenuItem>Themes</DropdownMenuItem>
 *         <DropdownMenuItem>GitHub</DropdownMenuItem>
 *       </DropdownMenuContent>
 *     </DropdownMenu>
 *   </BreadcrumbItem>
 * </template>
 * ```
 *
 * ----
 */
export const Dropdown: Story = {
  render: () => ({
    components: {
      ChevronDownIcon,
      SlashIcon,
      Breadcrumb,
      BreadcrumbItem,
      BreadcrumbLink,
      BreadcrumbList,
      BreadcrumbPage,
      BreadcrumbSeparator,
      DropdownMenu,
      DropdownMenuContent,
      DropdownMenuItem,
      DropdownMenuTrigger,
    },
    template: `
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink as-child>
              <a href="/">Home</a>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator>
            <SlashIcon />
          </BreadcrumbSeparator>
          <BreadcrumbItem>
            <DropdownMenu>
              <DropdownMenuTrigger
                class="flex items-center gap-1 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=\\'size-\\'])]:size-3.5"
              >
                Components
                <ChevronDownIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem>Documentation</DropdownMenuItem>
                <DropdownMenuItem>Themes</DropdownMenuItem>
                <DropdownMenuItem>GitHub</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </BreadcrumbItem>
          <BreadcrumbSeparator>
            <SlashIcon />
          </BreadcrumbSeparator>
          <BreadcrumbItem>
            <BreadcrumbPage>Breadcrumb</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>`,
  }),
};

/**
 * We provide a `<BreadcrumbEllipsis />` component to show a collapsed state when the breadcrumb is too long.
 *
 * ```vue showLineNumbers {2,11}
 * <script setup lang="ts">
 * import { BreadcrumbEllipsis } from "@/components/ui/breadcrumb"
 * //...
 * </script>
 *
 * <template>
 *   <Breadcrumb>
 *     <BreadcrumbList>
 *       
 *       <BreadcrumbItem>
 *         <BreadcrumbEllipsis />
 *       </BreadcrumbItem>
 *     
 *     </BreadcrumbList>
 *   </Breadcrumb>
 * </template>
 * ```
 *
 * ----
 */
export const Collapsed: Story = {
  render: () => ({
    components: {
      Breadcrumb,
      BreadcrumbEllipsis,
      BreadcrumbItem,
      BreadcrumbLink,
      BreadcrumbList,
      BreadcrumbPage,
      BreadcrumbSeparator,
    },
    template: `
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink as-child>
              <a href="/">Home</a>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbEllipsis />
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbLink as-child>
              <a href="/docs/components">Components</a>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Breadcrumb</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>`,
  }),
};

/**
 * To use a custom link component from your routing library, you can use the `as-child` prop on `<BreadcrumbLink />`.
 *
 * ```vue showLineNumbers {2,10-12}
 * <script setup lang="ts">
 * import { NuxtLink } from '#components'
 * // ...
 * </script>
 *
 * <template>
 *   <Breadcrumb>
 *     <BreadcrumbList>
 *       <BreadcrumbItem>
 *         <BreadcrumbLink as-child>
 *           <NuxtLink to="/">
 *             Home
 *           </NuxtLink>
 *         </BreadcrumbLink>
 *       </BreadcrumbItem>
 *       {/* ... *\/}
 *     </BreadcrumbList>
 *   </Breadcrumb>
 * </template>
 * ```
 *
 * ----
 */
export const LinkComponent: Story = {
  name: 'Link component',
  render: () => ({
    components: {
      NuxtLink,
      Breadcrumb,
      BreadcrumbItem,
      BreadcrumbLink,
      BreadcrumbList,
      BreadcrumbPage,
      BreadcrumbSeparator,
    },
    template: `
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink as-child>
              <NuxtLink to="/">
                Home
              </NuxtLink>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbLink as-child>
              <NuxtLink to="/docs/components">
                Components
              </NuxtLink>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Breadcrumb</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>`,
  }),
};

/**
 * Here's an example of a responsive breadcrumb that composes `<BreadcrumbItem />` with `<BreadcrumbEllipsis />`, ` <DropdownMenu />`, and `<Drawer />`.
 *
 * It displays a dropdown on desktop and a drawer on mobile.
 */
export const Responsive: Story = {
  render: () => ({
    components: {
      NuxtLink,
      Breadcrumb,
      BreadcrumbEllipsis,
      BreadcrumbItem,
      BreadcrumbLink,
      BreadcrumbList,
      BreadcrumbPage,
      BreadcrumbSeparator,
      Button,
      Drawer,
      DrawerClose,
      DrawerContent,
      DrawerDescription,
      DrawerFooter,
      DrawerHeader,
      DrawerTitle,
      DrawerTrigger,
      DropdownMenu,
      DropdownMenuContent,
      DropdownMenuItem,
      DropdownMenuTrigger,
    },
    setup() {
      const open = ref(false);
      const isDesktop = useMediaQuery('(min-width: 768px)');

      return { open, isDesktop };
    },
    template: `
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink as-child>
              <NuxtLink to="#">
                Home
              </NuxtLink>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <template>
            <BreadcrumbItem>
              <template v-if="isDesktop">
                <DropdownMenu v-model:open="open">
                  <DropdownMenuTrigger
                    class="flex items-center gap-1"
                    aria-label="Toggle menu"
                  >
                    <BreadcrumbEllipsis class="size-4" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <DropdownMenuItem
                    >
                      <NuxtLink to="#">
                        Documentation
                      </NuxtLink>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                    >
                      <NuxtLink to="#">
                        Building Your Application
                      </NuxtLink>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </template>
              <template v-else>
                <Drawer v-model:open="open">
                  <DrawerTrigger aria-label="Toggle Menu">
                    <BreadcrumbEllipsis class="h-4 w-4" />
                  </DrawerTrigger>
                  <DrawerContent>
                    <DrawerHeader class="text-left">
                      <DrawerTitle>Navigate to</DrawerTitle>
                      <DrawerDescription>
                        Select a page to navigate to.
                      </DrawerDescription>
                    </DrawerHeader>
                    <div class="grid gap-1 px-4">
                      <NuxtLink
                        to="#"
                        class="py-1 text-sm"
                      >
                        Documentation
                      </NuxtLink>
                      <NuxtLink
                        to="#"
                        class="py-1 text-sm"
                      >
                        Building Your Application
                      </NuxtLink>
                    </div>
                    <DrawerFooter class="pt-4">
                      <DrawerClose as-child>
                        <Button variant="outline">
                          Close
                        </Button>
                      </DrawerClose>
                    </DrawerFooter>
                  </DrawerContent>
                </Drawer>
              </template>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
          </template>
          <BreadcrumbItem
          >
            <template v-if="'#'">
              <BreadcrumbLink
                as-child
                class="max-w-20 truncate md:max-w-none"
              >
                <NuxtLink to="#">
                  Data Fetching
                </NuxtLink>
              </BreadcrumbLink>
              <BreadcrumbSeparator />
            </template>
            <template v-else>
              <BreadcrumbPage class="max-w-20 truncate md:max-w-none">
                Data Fetching
              </BreadcrumbPage>
            </template>
          </BreadcrumbItem>
          <BreadcrumbItem
          >
            <template v-if="undefined">
              <BreadcrumbLink
                as-child
                class="max-w-20 truncate md:max-w-none"
              >
                <NuxtLink>
                  Caching and Revalidating
                </NuxtLink>
              </BreadcrumbLink>
              <BreadcrumbSeparator />
            </template>
            <template v-else>
              <BreadcrumbPage class="max-w-20 truncate md:max-w-none">
                Caching and Revalidating
              </BreadcrumbPage>
            </template>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>`,
  }),
};

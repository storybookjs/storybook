import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { Calendar, Home, Inbox, Search, Settings } from '@lucide/vue';
import AppSidebar from '@/blocks/sidebar-07/components/AppSidebar.vue';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Separator } from '@/components/ui/separator';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar';

/**
 * A composable, themeable and customizable sidebar component.
 *
 * Sidebars are one of the most complex components to build. They are central
 * to any application and often contain a lot of moving parts.
 *
 * I don't like building sidebars. So I built 30+ of them. All kinds of
 * configurations. Then I extracted the core components into `Sidebar*.vue`.
 *
 * We now have a solid foundation to build on top of. Composable. Themeable.
 * Customizable.
 *
 * [Browse the Blocks Library](/blocks).
 */
const meta = {
  title: 'Components/Sidebar',
  component: Sidebar,
} satisfies Meta<typeof Sidebar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: {
      AppSidebar,
      Breadcrumb,
      BreadcrumbItem,
      BreadcrumbLink,
      BreadcrumbList,
      BreadcrumbPage,
      BreadcrumbSeparator,
      Separator,
      SidebarInset,
      SidebarProvider,
      SidebarTrigger,
    },
    template: `
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset>
          <header class="flex h-16 shrink-0 items-center gap-2 transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">
            <div class="flex items-center gap-2 px-4">
              <SidebarTrigger class="-ml-1" />
              <Separator
                orientation="vertical"
                class="mr-2 data-[orientation=vertical]:h-4"
              />
              <Breadcrumb>
                <BreadcrumbList>
                  <BreadcrumbItem class="hidden md:block">
                    <BreadcrumbLink href="#">
                      Building Your Application
                    </BreadcrumbLink>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator class="hidden md:block" />
                  <BreadcrumbItem>
                    <BreadcrumbPage>Data Fetching</BreadcrumbPage>
                  </BreadcrumbItem>
                </BreadcrumbList>
              </Breadcrumb>
            </div>
          </header>
          <div class="flex flex-1 flex-col gap-4 p-4 pt-0">
            <div class="grid auto-rows-min gap-4 md:grid-cols-3">
              <div class="bg-muted/50 aspect-video rounded-xl" />
              <div class="bg-muted/50 aspect-video rounded-xl" />
              <div class="bg-muted/50 aspect-video rounded-xl" />
            </div>
            <div class="bg-muted/50 min-h-[100vh] flex-1 rounded-xl md:min-h-min" />
          </div>
        </SidebarInset>
      </SidebarProvider>`,
  }),
};

/**
 * Let's start with the most basic sidebar A collapsible sidebar with a menu.
 *
 *   Add a `SidebarProvider` and `SidebarTrigger` at the root of your application
 *
 *   ```vue showLineNumbers
 *   <script setup lang="ts">
 *   import AppSidebar from '@/components/AppSidebar.vue'
 *   import { SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
 *   </script>
 *
 *   <template>
 *     <SidebarProvider>
 *       <AppSidebar />
 *       <main>
 *         <SidebarTrigger />
 *         <slot />
 *       </main>
 *     </SidebarProvider>
 *   </template>
 *   ```
 *
 *   Create a new sidebar component at `@/components/AppSidebar.vue`
 *
 *   ```vue showLineNumbers
 *   <script setup lang="ts">
 *   import { Sidebar, SidebarContent } from '@/components/ui/sidebar'
 *   </script>
 *
 *   <template>
 *     <Sidebar>
 *       <SidebarContent />
 *     </Sidebar>
 *   </template>
 *   ```
 *
 *   Now, let's add a `SidebarMenu` to the sidebar
 *
 *   We'll use the `SidebarMenu` component in a `SidebarGroup`.
 *
 *   ```vue showLineNumbers
 *   <script setup lang="ts">
 *   import { Calendar, Home, Inbox, Search, Settings } from '@lucide/vue'
 *   import {
 *     Sidebar,
 *     SidebarContent,
 *     SidebarGroup,
 *     SidebarGroupContent,
 *     SidebarGroupLabel,
 *     SidebarMenu,
 *     SidebarMenuButton,
 *     SidebarMenuItem,
 *   } from '@/components/ui/sidebar'
 *
 *   // Menu items.
 *   const items = [
 *     {
 *       title: 'Home',
 *       url: '#',
 *       icon: Home,
 *     },
 *     {
 *       title: 'Inbox',
 *       url: '#',
 *       icon: Inbox,
 *     },
 *     {
 *       title: 'Calendar',
 *       url: '#',
 *       icon: Calendar,
 *     },
 *     {
 *       title: 'Search',
 *       url: '#',
 *       icon: Search,
 *     },
 *     {
 *       title: 'Settings',
 *       url: '#',
 *       icon: Settings,
 *     },
 *   ]
 *   </script>
 *
 *   <template>
 *     <Sidebar>
 *       <SidebarContent>
 *         <SidebarGroup>
 *           <SidebarGroupLabel>Application</SidebarGroupLabel>
 *           <SidebarGroupContent>
 *             <SidebarMenu>
 *               <SidebarMenuItem v-for="item in items" :key="item.title">
 *                 <SidebarMenuButton as-child>
 *                   <a :href="item.url">
 *                     <component :is="item.icon" />
 *                     <span>{{ item.title }}</span>
 *                   </a>
 *                 </SidebarMenuButton>
 *               </SidebarMenuItem>
 *             </SidebarMenu>
 *           </SidebarGroupContent>
 *         </SidebarGroup>
 *       </SidebarContent>
 *     </Sidebar>
 *   </template>
 *   ```
 *
 *   You've created your first sidebar.
 *
 *   You should see something like this:
 *
 * <figure class="flex flex-col gap-4">
 *
 *   <figcaption class="text-center text-sm text-gray-500">
 *     Your first sidebar
 *   </figcaption>
 * </figure>
 */
export const YourFirstSidebar: Story = {
  render: () => ({
    components: {
      Calendar,
      Home,
      Inbox,
      Search,
      Settings,
      Sidebar,
      SidebarContent,
      SidebarGroup,
      SidebarGroupContent,
      SidebarGroupLabel,
      SidebarInset,
      SidebarMenu,
      SidebarMenuButton,
      SidebarMenuItem,
      SidebarProvider,
      SidebarTrigger,
    },
    setup() {
      // Menu items.

      return {};
    },
    template: `
      <SidebarProvider>
        <Sidebar>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel>Application</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton as-child>
                      <a href="#">
                        <Home />
                        <span>Home</span>
                      </a>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton as-child>
                      <a href="#">
                        <Inbox />
                        <span>Inbox</span>
                      </a>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton as-child>
                      <a href="#">
                        <Calendar />
                        <span>Calendar</span>
                      </a>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton as-child>
                      <a href="#">
                        <Search />
                        <span>Search</span>
                      </a>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton as-child>
                      <a href="#">
                        <Settings />
                        <span>Settings</span>
                      </a>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
        </Sidebar>
        <SidebarInset>
          <header class="flex items-center justify-between px-4 h-12">
            <SidebarTrigger />
          </header>
        </SidebarInset>
      </SidebarProvider>`,
  }),
};

import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { CircleCheckIcon, CircleHelpIcon, CircleIcon } from '@lucide/vue';
import ListItem from '@/components/demo/NavigationMenuItem.vue';
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  navigationMenuTriggerStyle,
} from '@/components/ui/navigation-menu';

/** A collection of links for navigating websites. */
const meta = {
  title: 'Components/Navigation Menu',
  component: NavigationMenu,
} satisfies Meta<typeof NavigationMenu>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Demo: Story = {
  render: () => ({
    components: {
      CircleCheckIcon,
      CircleHelpIcon,
      CircleIcon,
      NavigationMenu,
      NavigationMenuContent,
      NavigationMenuItem,
      NavigationMenuLink,
      NavigationMenuList,
      NavigationMenuTrigger,
      ListItem,
    },
    setup() {
      // eslint-disable-next-line import/no-named-default

      return { navigationMenuTriggerStyle };
    },
    template: `
      <NavigationMenu :viewport="false">
        <NavigationMenuList>
          <NavigationMenuItem>
            <NavigationMenuTrigger>Home</NavigationMenuTrigger>
            <NavigationMenuContent>
              <ul class="grid gap-2 md:w-[400px] lg:w-[500px] lg:grid-cols-[.75fr_1fr]">
                <li class="row-span-3">
                  <NavigationMenuLink as-child>
                    <a
                      class="from-muted/50 to-muted flex h-full w-full flex-col justify-end rounded-md bg-linear-to-b p-6 no-underline outline-hidden select-none focus:shadow-md"
                      href="/"
                    >
                      <div class="mt-4 mb-2 text-lg font-medium">
                        shadcn/ui
                      </div>
                      <p class="text-muted-foreground text-sm leading-tight">
                        Beautifully designed components built with Tailwind CSS.
                      </p>
                    </a>
                  </NavigationMenuLink>
                </li>
                <ListItem to="/docs" title="Introduction">
                  Re-usable components built using Radix UI and Tailwind CSS.
                </ListItem>
                <ListItem to="/docs/installation" title="Installation">
                  How to install dependencies and structure your app.
                </ListItem>
                <ListItem to="/docs/primitives/typography" title="Typography">
                  Styles for headings, paragraphs, lists...etc
                </ListItem>
              </ul>
            </NavigationMenuContent>
          </NavigationMenuItem>
          <NavigationMenuItem>
            <NavigationMenuTrigger>Components</NavigationMenuTrigger>
            <NavigationMenuContent>
              <ul class="grid w-[400px] gap-2 md:w-[500px] md:grid-cols-2 lg:w-[600px]">
                <ListItem
                  title="Alert Dialog"
                  to="/docs/primitives/alert-dialog"
                >
                  A modal dialog that interrupts the user with important content and expects a response.
                </ListItem>
                <ListItem
                  title="Hover Card"
                  to="/docs/primitives/hover-card"
                >
                  For sighted users to preview content available behind a link.
                </ListItem>
                <ListItem
                  title="Progress"
                  to="/docs/primitives/progress"
                >
                  Displays an indicator showing the completion progress of a task, typically displayed as a progress bar.
                </ListItem>
                <ListItem
                  title="Scroll-area"
                  to="/docs/primitives/scroll-area"
                >
                  Visually or semantically separates content.
                </ListItem>
                <ListItem
                  title="Tabs"
                  to="/docs/primitives/tabs"
                >
                  A set of layered sections of content—known as tab panels—that are displayed one at a time.
                </ListItem>
                <ListItem
                  title="Tooltip"
                  to="/docs/primitives/tooltip"
                >
                  A popup that displays information related to an element when the element receives keyboard focus or the mouse hovers over it.
                </ListItem>
              </ul>
            </NavigationMenuContent>
          </NavigationMenuItem>
          <NavigationMenuItem>
            <NavigationMenuLink as-child :class="navigationMenuTriggerStyle()">
              <a href="/docs">Docs</a>
            </NavigationMenuLink>
          </NavigationMenuItem>
          <NavigationMenuItem>
            <NavigationMenuTrigger>List</NavigationMenuTrigger>
            <NavigationMenuContent>
              <ul class="grid w-[300px] gap-4">
                <li>
                  <NavigationMenuLink as-child>
                    <a href="#">
                      <div class="font-medium">Components</div>
                      <div class="text-muted-foreground">
                        Browse all components in the library.
                      </div>
                    </a>
                  </NavigationMenuLink>
                  <NavigationMenuLink as-child>
                    <a href="#">
                      <div class="font-medium">Documentation</div>
                      <div class="text-muted-foreground">
                        Learn how to use the library.
                      </div>
                    </a>
                  </NavigationMenuLink>
                  <NavigationMenuLink as-child>
                    <a href="#">
                      <div class="font-medium">Blog</div>
                      <div class="text-muted-foreground">
                        Read our latest blog posts.
                      </div>
                    </a>
                  </NavigationMenuLink>
                </li>
              </ul>
            </NavigationMenuContent>
          </NavigationMenuItem>
          <NavigationMenuItem>
            <NavigationMenuTrigger>Simple</NavigationMenuTrigger>
            <NavigationMenuContent>
              <ul class="grid w-[200px] gap-4">
                <li>
                  <NavigationMenuLink as-child>
                    <a href="#">Components</a>
                  </NavigationMenuLink>
                  <NavigationMenuLink as-child>
                    <a href="#">Documentation</a>
                  </NavigationMenuLink>
                  <NavigationMenuLink as-child>
                    <a href="#">Blocks</a>
                  </NavigationMenuLink>
                </li>
              </ul>
            </NavigationMenuContent>
          </NavigationMenuItem>
          <NavigationMenuItem>
            <NavigationMenuTrigger>With Icon</NavigationMenuTrigger>
            <NavigationMenuContent>
              <ul class="grid w-[200px] gap-4">
                <li>
                  <NavigationMenuLink as-child>
                    <a href="#" class="flex-row items-center gap-2">
                      <CircleHelpIcon />
                      Backlog
                    </a>
                  </NavigationMenuLink>
                  <NavigationMenuLink as-child>
                    <a href="#" class="flex-row items-center gap-2">
                      <CircleIcon />
                      To Do
                    </a>
                  </NavigationMenuLink>
                  <NavigationMenuLink as-child>
                    <a href="#" class="flex-row items-center gap-2">
                      <CircleCheckIcon />
                      Done
                    </a>
                  </NavigationMenuLink>
                </li>
              </ul>
            </NavigationMenuContent>
          </NavigationMenuItem>
        </NavigationMenuList>
      </NavigationMenu>`,
  }),
};

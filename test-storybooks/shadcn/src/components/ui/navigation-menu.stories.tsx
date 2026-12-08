import { DirectionProvider } from "@/components/ui/direction"
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  navigationMenuTriggerStyle,
} from "@/components/ui/navigation-menu"
import {
  CircleAlertIcon,
  CircleCheckIcon,
  CircleDashedIcon,
} from "lucide-react"
import Link from "next/link"

import preview from "#.storybook/preview"

const meta = preview.meta({
  title: "Components/Navigation Menu",
  component: NavigationMenu,
})

export const Demo = meta.story({
  render: () => (
    <NavigationMenu>
      <NavigationMenuList>
        <NavigationMenuItem>
          <NavigationMenuTrigger>Getting started</NavigationMenuTrigger>
          <NavigationMenuContent>
            <ul className="w-96">
              <li>
                <NavigationMenuLink render={<Link href="/docs" />}>
                  <div className="flex flex-col gap-1 text-sm">
                    <div className="leading-none font-medium">Introduction</div>
                    <div className="line-clamp-2 text-muted-foreground">
                      Re-usable components built with Tailwind CSS.
                    </div>
                  </div>
                </NavigationMenuLink>
              </li>
              <li>
                <NavigationMenuLink render={<Link href="/docs/installation" />}>
                  <div className="flex flex-col gap-1 text-sm">
                    <div className="leading-none font-medium">Installation</div>
                    <div className="line-clamp-2 text-muted-foreground">
                      How to install dependencies and structure your app.
                    </div>
                  </div>
                </NavigationMenuLink>
              </li>
              <li>
                <NavigationMenuLink
                  render={<Link href="/docs/primitives/typography" />}
                >
                  <div className="flex flex-col gap-1 text-sm">
                    <div className="leading-none font-medium">Typography</div>
                    <div className="line-clamp-2 text-muted-foreground">
                      Styles for headings, paragraphs, lists...etc
                    </div>
                  </div>
                </NavigationMenuLink>
              </li>
            </ul>
          </NavigationMenuContent>
        </NavigationMenuItem>
        <NavigationMenuItem className="hidden md:flex">
          <NavigationMenuTrigger>Components</NavigationMenuTrigger>
          <NavigationMenuContent>
            <ul className="grid w-[400px] gap-2 md:w-[500px] md:grid-cols-2 lg:w-[600px]">
              <li>
                <NavigationMenuLink
                  render={<Link href="/docs/primitives/alert-dialog" />}
                >
                  <div className="flex flex-col gap-1 text-sm">
                    <div className="leading-none font-medium">Alert Dialog</div>
                    <div className="line-clamp-2 text-muted-foreground">
                      A modal dialog that interrupts the user with important
                      content and expects a response.
                    </div>
                  </div>
                </NavigationMenuLink>
              </li>
              <li>
                <NavigationMenuLink
                  render={<Link href="/docs/primitives/hover-card" />}
                >
                  <div className="flex flex-col gap-1 text-sm">
                    <div className="leading-none font-medium">Hover Card</div>
                    <div className="line-clamp-2 text-muted-foreground">
                      For sighted users to preview content available behind a
                      link.
                    </div>
                  </div>
                </NavigationMenuLink>
              </li>
              <li>
                <NavigationMenuLink
                  render={<Link href="/docs/primitives/progress" />}
                >
                  <div className="flex flex-col gap-1 text-sm">
                    <div className="leading-none font-medium">Progress</div>
                    <div className="line-clamp-2 text-muted-foreground">
                      Displays an indicator showing the completion progress of a
                      task, typically displayed as a progress bar.
                    </div>
                  </div>
                </NavigationMenuLink>
              </li>
              <li>
                <NavigationMenuLink
                  render={<Link href="/docs/primitives/scroll-area" />}
                >
                  <div className="flex flex-col gap-1 text-sm">
                    <div className="leading-none font-medium">Scroll-area</div>
                    <div className="line-clamp-2 text-muted-foreground">
                      Visually or semantically separates content.
                    </div>
                  </div>
                </NavigationMenuLink>
              </li>
              <li>
                <NavigationMenuLink
                  render={<Link href="/docs/primitives/tabs" />}
                >
                  <div className="flex flex-col gap-1 text-sm">
                    <div className="leading-none font-medium">Tabs</div>
                    <div className="line-clamp-2 text-muted-foreground">
                      A set of layered sections of content—known as tab
                      panels—that are displayed one at a time.
                    </div>
                  </div>
                </NavigationMenuLink>
              </li>
              <li>
                <NavigationMenuLink
                  render={<Link href="/docs/primitives/tooltip" />}
                >
                  <div className="flex flex-col gap-1 text-sm">
                    <div className="leading-none font-medium">Tooltip</div>
                    <div className="line-clamp-2 text-muted-foreground">
                      A popup that displays information related to an element
                      when the element receives keyboard focus or the mouse
                      hovers over it.
                    </div>
                  </div>
                </NavigationMenuLink>
              </li>
            </ul>
          </NavigationMenuContent>
        </NavigationMenuItem>
        <NavigationMenuItem>
          <NavigationMenuTrigger>With Icon</NavigationMenuTrigger>
          <NavigationMenuContent>
            <ul className="grid w-[200px]">
              <li>
                <NavigationMenuLink
                  render={
                    <Link href="#" className="flex-row items-center gap-2" />
                  }
                >
                  <CircleAlertIcon />
                  Backlog
                </NavigationMenuLink>
                <NavigationMenuLink
                  render={
                    <Link href="#" className="flex-row items-center gap-2" />
                  }
                >
                  <CircleDashedIcon />
                  To Do
                </NavigationMenuLink>
                <NavigationMenuLink
                  render={
                    <Link href="#" className="flex-row items-center gap-2" />
                  }
                >
                  <CircleCheckIcon />
                  Done
                </NavigationMenuLink>
              </li>
            </ul>
          </NavigationMenuContent>
        </NavigationMenuItem>
        <NavigationMenuItem>
          <NavigationMenuLink
            render={<Link href="/docs" />}
            className={navigationMenuTriggerStyle()}
          >
            Docs
          </NavigationMenuLink>
        </NavigationMenuItem>
      </NavigationMenuList>
    </NavigationMenu>
  ),
  play: async ({ canvas, userEvent }) =>
    userEvent.click(canvas.getByRole("button", { name: "Getting started" })),
})

export const Rtl = meta.story({
  render: () => (
    <DirectionProvider direction="rtl">
      <div dir="rtl" lang="ar">
        <NavigationMenu align="end">
          <NavigationMenuList>
            <NavigationMenuItem>
              <NavigationMenuTrigger>البدء</NavigationMenuTrigger>
              <NavigationMenuContent dir="rtl">
                <ul className="w-96">
                  <li>
                    <NavigationMenuLink render={<Link href="/docs" />}>
                      <div className="flex flex-col gap-1 text-sm">
                        <div className="leading-none font-medium">مقدمة</div>
                        <div className="line-clamp-2 text-muted-foreground">
                          مكونات قابلة لإعادة الاستخدام مبنية باستخدام Tailwind
                          CSS.
                        </div>
                      </div>
                    </NavigationMenuLink>
                  </li>
                  <li>
                    <NavigationMenuLink
                      render={<Link href="/docs/installation" />}
                    >
                      <div className="flex flex-col gap-1 text-sm">
                        <div className="leading-none font-medium">التثبيت</div>
                        <div className="line-clamp-2 text-muted-foreground">
                          كيفية تثبيت التبعيات وتنظيم تطبيقك.
                        </div>
                      </div>
                    </NavigationMenuLink>
                  </li>
                  <li>
                    <NavigationMenuLink
                      render={<Link href="/docs/primitives/typography" />}
                    >
                      <div className="flex flex-col gap-1 text-sm">
                        <div className="leading-none font-medium">الطباعة</div>
                        <div className="line-clamp-2 text-muted-foreground">
                          أنماط للعناوين والفقرات والقوائم...إلخ
                        </div>
                      </div>
                    </NavigationMenuLink>
                  </li>
                </ul>
              </NavigationMenuContent>
            </NavigationMenuItem>
            <NavigationMenuItem className="hidden md:flex">
              <NavigationMenuTrigger>المكونات</NavigationMenuTrigger>
              <NavigationMenuContent dir="rtl">
                <ul className="grid w-[400px] gap-2 md:w-[500px] md:grid-cols-2 lg:w-[600px]">
                  <li>
                    <NavigationMenuLink
                      render={<Link href="/docs/primitives/alert-dialog" />}
                    >
                      <div className="flex flex-col gap-1 text-sm">
                        <div className="leading-none font-medium">
                          حوار التنبيه
                        </div>
                        <div className="line-clamp-2 text-muted-foreground">
                          حوار نافذة يقطع المستخدم بمحتوى مهم ويتوقع استجابة.
                        </div>
                      </div>
                    </NavigationMenuLink>
                  </li>
                  <li>
                    <NavigationMenuLink
                      render={<Link href="/docs/primitives/hover-card" />}
                    >
                      <div className="flex flex-col gap-1 text-sm">
                        <div className="leading-none font-medium">
                          بطاقة التحويم
                        </div>
                        <div className="line-clamp-2 text-muted-foreground">
                          للمستخدمين المبصرين لمعاينة المحتوى المتاح خلف الرابط.
                        </div>
                      </div>
                    </NavigationMenuLink>
                  </li>
                  <li>
                    <NavigationMenuLink
                      render={<Link href="/docs/primitives/progress" />}
                    >
                      <div className="flex flex-col gap-1 text-sm">
                        <div className="leading-none font-medium">التقدم</div>
                        <div className="line-clamp-2 text-muted-foreground">
                          يعرض مؤشرًا يوضح تقدم إتمام المهمة، عادةً يتم عرضه كشريط
                          تقدم.
                        </div>
                      </div>
                    </NavigationMenuLink>
                  </li>
                  <li>
                    <NavigationMenuLink
                      render={<Link href="/docs/primitives/scroll-area" />}
                    >
                      <div className="flex flex-col gap-1 text-sm">
                        <div className="leading-none font-medium">
                          منطقة التمرير
                        </div>
                        <div className="line-clamp-2 text-muted-foreground">
                          يفصل المحتوى بصريًا أو دلاليًا.
                        </div>
                      </div>
                    </NavigationMenuLink>
                  </li>
                  <li>
                    <NavigationMenuLink
                      render={<Link href="/docs/primitives/tabs" />}
                    >
                      <div className="flex flex-col gap-1 text-sm">
                        <div className="leading-none font-medium">
                          التبويبات
                        </div>
                        <div className="line-clamp-2 text-muted-foreground">
                          مجموعة من أقسام المحتوى المتعددة الطبقات—المعروفة
                          بألواح التبويب—التي يتم عرضها واحدة في كل مرة.
                        </div>
                      </div>
                    </NavigationMenuLink>
                  </li>
                  <li>
                    <NavigationMenuLink
                      render={<Link href="/docs/primitives/tooltip" />}
                    >
                      <div className="flex flex-col gap-1 text-sm">
                        <div className="leading-none font-medium">تلميح</div>
                        <div className="line-clamp-2 text-muted-foreground">
                          نافذة منبثقة تعرض معلومات متعلقة بعنصر عندما يتلقى
                          العنصر التركيز على لوحة المفاتيح أو عند تحويم الماوس
                          فوقه.
                        </div>
                      </div>
                    </NavigationMenuLink>
                  </li>
                </ul>
              </NavigationMenuContent>
            </NavigationMenuItem>
            <NavigationMenuItem>
              <NavigationMenuTrigger>مع أيقونة</NavigationMenuTrigger>
              <NavigationMenuContent dir="rtl">
                <ul className="grid w-[200px]">
                  <li>
                    <NavigationMenuLink
                      render={
                        <Link
                          href="#"
                          className="flex-row items-center gap-2"
                        />
                      }
                    >
                      <CircleAlertIcon />
                      قائمة الانتظار
                    </NavigationMenuLink>
                    <NavigationMenuLink
                      render={
                        <Link
                          href="#"
                          className="flex-row items-center gap-2"
                        />
                      }
                    >
                      <CircleDashedIcon />
                      المهام
                    </NavigationMenuLink>
                    <NavigationMenuLink
                      render={
                        <Link
                          href="#"
                          className="flex-row items-center gap-2"
                        />
                      }
                    >
                      <CircleCheckIcon />
                      منجز
                    </NavigationMenuLink>
                  </li>
                </ul>
              </NavigationMenuContent>
            </NavigationMenuItem>
            <NavigationMenuItem>
              <NavigationMenuLink
                render={<Link href="/docs" />}
                className={navigationMenuTriggerStyle()}
              >
                الوثائق
              </NavigationMenuLink>
            </NavigationMenuItem>
          </NavigationMenuList>
        </NavigationMenu>
      </div>
    </DirectionProvider>
  ),
  play: async ({ canvas, userEvent }) =>
    userEvent.click(canvas.getByRole("button", { name: "البدء" })),
})

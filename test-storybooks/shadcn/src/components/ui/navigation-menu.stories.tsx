import {
  type Translations,
  useTranslation,
} from "@/components/language-selector"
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
import * as React from "react"

import preview from "#.storybook/preview"

const meta = preview.meta({
  title: "Components/Navigation Menu",
  component: NavigationMenu,
})

function ListItem({
  title,
  children,
  href,
  ...props
}: React.ComponentPropsWithoutRef<"li"> & { href: string }) {
  return (
    <li {...props}>
      <NavigationMenuLink render={<Link href={href} />}>
        <div className="flex flex-col gap-1 text-sm">
          <div className="leading-none font-medium">{title}</div>
          <div className="line-clamp-2 text-muted-foreground">{children}</div>
        </div>
      </NavigationMenuLink>
    </li>
  )
}

export const Demo = meta.story(() => {
  const components: { title: string; href: string; description: string }[] = [
    {
      title: "Alert Dialog",
      href: "/docs/primitives/alert-dialog",
      description:
        "A modal dialog that interrupts the user with important content and expects a response.",
    },
    {
      title: "Hover Card",
      href: "/docs/primitives/hover-card",
      description:
        "For sighted users to preview content available behind a link.",
    },
    {
      title: "Progress",
      href: "/docs/primitives/progress",
      description:
        "Displays an indicator showing the completion progress of a task, typically displayed as a progress bar.",
    },
    {
      title: "Scroll-area",
      href: "/docs/primitives/scroll-area",
      description: "Visually or semantically separates content.",
    },
    {
      title: "Tabs",
      href: "/docs/primitives/tabs",
      description:
        "A set of layered sections of content—known as tab panels—that are displayed one at a time.",
    },
    {
      title: "Tooltip",
      href: "/docs/primitives/tooltip",
      description:
        "A popup that displays information related to an element when the element receives keyboard focus or the mouse hovers over it.",
    },
  ]

  return (
    <NavigationMenu>
      <NavigationMenuList>
        <NavigationMenuItem>
          <NavigationMenuTrigger>Getting started</NavigationMenuTrigger>
          <NavigationMenuContent>
            <ul className="w-96">
              <ListItem href="/docs" title="Introduction">
                Re-usable components built with Tailwind CSS.
              </ListItem>
              <ListItem href="/docs/installation" title="Installation">
                How to install dependencies and structure your app.
              </ListItem>
              <ListItem href="/docs/primitives/typography" title="Typography">
                Styles for headings, paragraphs, lists...etc
              </ListItem>
            </ul>
          </NavigationMenuContent>
        </NavigationMenuItem>
        <NavigationMenuItem className="hidden md:flex">
          <NavigationMenuTrigger>Components</NavigationMenuTrigger>
          <NavigationMenuContent>
            <ul className="grid w-[400px] gap-2 md:w-[500px] md:grid-cols-2 lg:w-[600px]">
              {components.map((component) => (
                <ListItem
                  key={component.title}
                  title={component.title}
                  href={component.href}
                >
                  {component.description}
                </ListItem>
              ))}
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
  )
})

function NavigationMenuRtlListItem({
  title,
  children,
  href,
  ...props
}: React.ComponentPropsWithoutRef<"li"> & { href: string }) {
  return (
    <li {...props}>
      <NavigationMenuLink render={<Link href={href} />}>
        <div className="flex flex-col gap-1 text-sm">
          <div className="leading-none font-medium">{title}</div>
          <div className="line-clamp-2 text-muted-foreground">{children}</div>
        </div>
      </NavigationMenuLink>
    </li>
  )
}

export const Rtl = meta.story(() => {
  const translations: Translations = {
    en: {
      dir: "ltr",
      values: {
        gettingStarted: "Getting started",
        introduction: "Introduction",
        introductionDesc: "Re-usable components built with Tailwind CSS.",
        installation: "Installation",
        installationDesc: "How to install dependencies and structure your app.",
        typography: "Typography",
        typographyDesc: "Styles for headings, paragraphs, lists...etc",
        components: "Components",
        alertDialog: "Alert Dialog",
        alertDialogDesc:
          "A modal dialog that interrupts the user with important content and expects a response.",
        hoverCard: "Hover Card",
        hoverCardDesc:
          "For sighted users to preview content available behind a link.",
        progress: "Progress",
        progressDesc:
          "Displays an indicator showing the completion progress of a task, typically displayed as a progress bar.",
        scrollArea: "Scroll-area",
        scrollAreaDesc: "Visually or semantically separates content.",
        tabs: "Tabs",
        tabsDesc:
          "A set of layered sections of content—known as tab panels—that are displayed one at a time.",
        tooltip: "Tooltip",
        tooltipDesc:
          "A popup that displays information related to an element when the element receives keyboard focus or the mouse hovers over it.",
        withIcon: "With Icon",
        backlog: "Backlog",
        toDo: "To Do",
        done: "Done",
        docs: "Docs",
      },
    },
    ar: {
      dir: "rtl",
      values: {
        gettingStarted: "البدء",
        introduction: "مقدمة",
        introductionDesc:
          "مكونات قابلة لإعادة الاستخدام مبنية باستخدام Tailwind CSS.",
        installation: "التثبيت",
        installationDesc: "كيفية تثبيت التبعيات وتنظيم تطبيقك.",
        typography: "الطباعة",
        typographyDesc: "أنماط للعناوين والفقرات والقوائم...إلخ",
        components: "المكونات",
        alertDialog: "حوار التنبيه",
        alertDialogDesc: "حوار نافذة يقطع المستخدم بمحتوى مهم ويتوقع استجابة.",
        hoverCard: "بطاقة التحويم",
        hoverCardDesc: "للمستخدمين المبصرين لمعاينة المحتوى المتاح خلف الرابط.",
        progress: "التقدم",
        progressDesc:
          "يعرض مؤشرًا يوضح تقدم إتمام المهمة، عادةً يتم عرضه كشريط تقدم.",
        scrollArea: "منطقة التمرير",
        scrollAreaDesc: "يفصل المحتوى بصريًا أو دلاليًا.",
        tabs: "التبويبات",
        tabsDesc:
          "مجموعة من أقسام المحتوى المتعددة الطبقات—المعروفة بألواح التبويب—التي يتم عرضها واحدة في كل مرة.",
        tooltip: "تلميح",
        tooltipDesc:
          "نافذة منبثقة تعرض معلومات متعلقة بعنصر عندما يتلقى العنصر التركيز على لوحة المفاتيح أو عند تحويم الماوس فوقه.",
        withIcon: "مع أيقونة",
        backlog: "قائمة الانتظار",
        toDo: "المهام",
        done: "منجز",
        docs: "الوثائق",
      },
    },
    he: {
      dir: "rtl",
      values: {
        gettingStarted: "התחלה",
        introduction: "הקדמה",
        introductionDesc: "רכיבים לשימוש חוזר שנבנו עם Tailwind CSS.",
        installation: "התקנה",
        installationDesc: "כיצד להתקין תלויות ולבנות את האפליקציה שלך.",
        typography: "טיפוגרפיה",
        typographyDesc: "סגנונות לכותרות, פסקאות, רשימות...וכו'",
        components: "רכיבים",
        alertDialog: "דיאלוג התראה",
        alertDialogDesc:
          "דיאלוג מודאלי שמפריע למשתמש עם תוכן חשוב ומצפה לתגובה.",
        hoverCard: "כרטיס ריחוף",
        hoverCardDesc:
          "למשתמשים רואים כדי להציג תצוגה מקדימה של תוכן זמין מאחורי קישור.",
        progress: "התקדמות",
        progressDesc:
          "מציג אינדיקטור המציג את התקדמות ההשלמה של משימה, בדרך כלל מוצג כסרגל התקדמות.",
        scrollArea: "אזור גלילה",
        scrollAreaDesc: "מפריד תוכן חזותית או סמנטית.",
        tabs: "כרטיסיות",
        tabsDesc:
          "קבוצה של חלקי תוכן מרובדים—המכונים לוחות כרטיסיות—המוצגים אחד בכל פעם.",
        tooltip: "טולטיפ",
        tooltipDesc:
          "חלון קופץ המציג מידע הקשור לאלמנט כאשר האלמנט מקבל מיקוד מקלדת או כאשר העכבר מרחף מעליו.",
        withIcon: "עם אייקון",
        backlog: "רשימת המתנה",
        toDo: "לעשות",
        done: "הושלם",
        docs: "תיעוד",
      },
    },
  }

  const components = [
    {
      titleKey: "alertDialog" as const,
      descriptionKey: "alertDialogDesc" as const,
      href: "/docs/primitives/alert-dialog",
    },
    {
      titleKey: "hoverCard" as const,
      descriptionKey: "hoverCardDesc" as const,
      href: "/docs/primitives/hover-card",
    },
    {
      titleKey: "progress" as const,
      descriptionKey: "progressDesc" as const,
      href: "/docs/primitives/progress",
    },
    {
      titleKey: "scrollArea" as const,
      descriptionKey: "scrollAreaDesc" as const,
      href: "/docs/primitives/scroll-area",
    },
    {
      titleKey: "tabs" as const,
      descriptionKey: "tabsDesc" as const,
      href: "/docs/primitives/tabs",
    },
    {
      titleKey: "tooltip" as const,
      descriptionKey: "tooltipDesc" as const,
      href: "/docs/primitives/tooltip",
    },
  ] as const

  const { dir, t, language } = useTranslation(translations, "ar")

  return (
    <NavigationMenu dir={dir} align={dir === "rtl" ? "end" : "start"}>
      <NavigationMenuList>
        <NavigationMenuItem>
          <NavigationMenuTrigger>{t.gettingStarted}</NavigationMenuTrigger>
          <NavigationMenuContent
            dir={dir}
            data-lang={dir === "rtl" ? language : undefined}
          >
            <ul className="w-96">
              <NavigationMenuRtlListItem href="/docs" title={t.introduction}>
                {t.introductionDesc}
              </NavigationMenuRtlListItem>
              <NavigationMenuRtlListItem
                href="/docs/installation"
                title={t.installation}
              >
                {t.installationDesc}
              </NavigationMenuRtlListItem>
              <NavigationMenuRtlListItem
                href="/docs/primitives/typography"
                title={t.typography}
              >
                {t.typographyDesc}
              </NavigationMenuRtlListItem>
            </ul>
          </NavigationMenuContent>
        </NavigationMenuItem>
        <NavigationMenuItem className="hidden md:flex">
          <NavigationMenuTrigger>{t.components}</NavigationMenuTrigger>
          <NavigationMenuContent
            dir={dir}
            data-lang={dir === "rtl" ? language : undefined}
          >
            <ul className="grid w-[400px] gap-2 md:w-[500px] md:grid-cols-2 lg:w-[600px]">
              {components.map((component) => (
                <NavigationMenuRtlListItem
                  key={component.titleKey}
                  title={t[component.titleKey]}
                  href={component.href}
                >
                  {t[component.descriptionKey]}
                </NavigationMenuRtlListItem>
              ))}
            </ul>
          </NavigationMenuContent>
        </NavigationMenuItem>
        <NavigationMenuItem>
          <NavigationMenuTrigger>{t.withIcon}</NavigationMenuTrigger>
          <NavigationMenuContent
            dir={dir}
            data-lang={dir === "rtl" ? language : undefined}
          >
            <ul className="grid w-[200px]">
              <li>
                <NavigationMenuLink
                  render={
                    <Link href="#" className="flex-row items-center gap-2" />
                  }
                >
                  <CircleAlertIcon />
                  {t.backlog}
                </NavigationMenuLink>
                <NavigationMenuLink
                  render={
                    <Link href="#" className="flex-row items-center gap-2" />
                  }
                >
                  <CircleDashedIcon />
                  {t.toDo}
                </NavigationMenuLink>
                <NavigationMenuLink
                  render={
                    <Link href="#" className="flex-row items-center gap-2" />
                  }
                >
                  <CircleCheckIcon />
                  {t.done}
                </NavigationMenuLink>
              </li>
            </ul>
          </NavigationMenuContent>
        </NavigationMenuItem>
        <NavigationMenuItem>
          <NavigationMenuLink
            render={<Link href="/docs" />}
            className={navigationMenuTriggerStyle()}
            data-lang={dir === "rtl" ? language : undefined}
          >
            {t.docs}
          </NavigationMenuLink>
        </NavigationMenuItem>
      </NavigationMenuList>
    </NavigationMenu>
  )
})

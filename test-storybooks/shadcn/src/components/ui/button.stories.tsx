import { Button, buttonVariants } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { IconGitBranch, IconGitFork } from "@tabler/icons-react"
import {
  ArrowRightIcon,
  ArrowUpIcon,
  ArrowUpRightIcon,
  CircleFadingArrowUpIcon,
  PlusIcon,
} from "lucide-react"

import preview from "#.storybook/preview"

/** Displays a button or a component that looks like a button. */
const meta = preview.meta({ title: "Components/Button", component: Button })

export const Demo = meta.story(() => (
  <div className="flex flex-wrap items-center gap-2 md:flex-row">
    <Button variant="outline">Button</Button>
    <Button variant="outline" size="icon" aria-label="Submit">
      <ArrowUpIcon />
    </Button>
  </div>
))

/** Use the `size` prop to change the size of the button. */
export const Size = meta.story(() => (
  <div className="flex flex-col items-start gap-8 sm:flex-row">
    <div className="flex items-start gap-2">
      <Button size="xs" variant="outline">
        Extra Small
      </Button>
      <Button size="icon-xs" aria-label="Submit" variant="outline">
        <ArrowUpRightIcon />
      </Button>
    </div>
    <div className="flex items-start gap-2">
      <Button size="sm" variant="outline">
        Small
      </Button>
      <Button size="icon-sm" aria-label="Submit" variant="outline">
        <ArrowUpRightIcon />
      </Button>
    </div>
    <div className="flex items-start gap-2">
      <Button variant="outline">Default</Button>
      <Button size="icon" aria-label="Submit" variant="outline">
        <ArrowUpRightIcon />
      </Button>
    </div>
    <div className="flex items-start gap-2">
      <Button variant="outline" size="lg">
        Large
      </Button>
      <Button size="icon-lg" aria-label="Submit" variant="outline">
        <ArrowUpRightIcon />
      </Button>
    </div>
  </div>
))

export const Default = meta.story(() => <Button>Button</Button>)

export const Outline = meta.story(() => (
  <Button variant="outline">Outline</Button>
))

export const Secondary = meta.story(() => (
  <Button variant="secondary">Secondary</Button>
))

export const Ghost = meta.story(() => <Button variant="ghost">Ghost</Button>)

export const Destructive = meta.story(() => (
  <Button variant="destructive">Destructive</Button>
))

export const Link = meta.story(() => <Button variant="link">Link</Button>)

export const Icon = meta.story(() => (
  <Button variant="outline" size="icon">
    <CircleFadingArrowUpIcon />
  </Button>
))

/** Remember to add the `data-icon="inline-start"` or `data-icon="inline-end"` attribute to the icon for the correct spacing. */
export const WithIcon = meta.story(() => (
  <div className="flex gap-2">
    <Button variant="outline">
      <IconGitBranch data-icon="inline-start" /> New Branch
    </Button>
    <Button variant="outline">
      Fork
      <IconGitFork data-icon="inline-end" />
    </Button>
  </div>
))

/** Use the `rounded-full` class to make the button rounded. */
export const Rounded = meta.story(() => (
  <div className="flex gap-2">
    <Button className="rounded-full">Get Started</Button>
    <Button variant="outline" size="icon" className="rounded-full">
      <ArrowUpIcon />
    </Button>
  </div>
))

/** Render a `<Spinner />` component inside the button to show a loading state. Remember to add the `data-icon="inline-start"` or `data-icon="inline-end"` attribute to the spinner for the correct spacing. */
export const ButtonSpinner = meta.story(() => (
  <div className="flex gap-2">
    <Button variant="outline" disabled>
      <Spinner data-icon="inline-start" />
      Generating
    </Button>
    <Button variant="secondary" disabled>
      Downloading
      <Spinner data-icon="inline-start" />
    </Button>
  </div>
))

/**
 * You can use the `buttonVariants` helper to make a link look like a button.
 *
 * **Do not use `<Button render={<a />} nativeButton={false} />` for links.** The Base UI `Button` component always applies `role="button"`, which overrides the semantic link role on `<a>` elements. Use `buttonVariants` with a plain `<a>` tag instead.
 */
export const Render = meta.story(() => (
  <a href="#" className={buttonVariants({ variant: "secondary", size: "sm" })}>
    Login
  </a>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <div className="flex flex-wrap items-center gap-2 md:flex-row" dir="rtl">
    <Button variant="outline">زر</Button>
    <Button variant="destructive">حذف</Button>
    <Button variant="outline">
      إرسال <ArrowRightIcon className="rtl:rotate-180" data-icon="inline-end" />
    </Button>
    <Button variant="outline" size="icon" aria-label="Add">
      <PlusIcon />
    </Button>
    <Button variant="secondary" disabled>
      <Spinner data-icon="inline-start" /> جاري التحميل
    </Button>
  </div>
))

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

const meta = preview.meta({ title: "Components/Button", component: Button })

export const Demo = meta.story(() => (
  <div className="flex flex-wrap items-center gap-2">
    <Button variant="outline">Button</Button>
    <Button variant="outline" size="icon" aria-label="Submit">
      <ArrowUpIcon />
    </Button>
  </div>
))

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
  <Button variant="outline" size="icon" aria-label="Upgrade">
    <CircleFadingArrowUpIcon />
  </Button>
))

/** `data-icon="inline-start"` or `"inline-end"` on the icon gives it the right room. */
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

/** `rounded-full` rounds the button. */
export const Rounded = meta.story(() => (
  <div className="flex gap-2">
    <Button className="rounded-full">Get Started</Button>
    <Button variant="outline" size="icon" className="rounded-full">
      <ArrowUpIcon />
    </Button>
  </div>
))

/** A spinner shows that the button is busy; it takes a `data-icon` as an icon does. */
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
 * A link that looks like a button: `buttonVariants` on an `<a>`. `Button` with `render={<a />}`
 * would make it a button to a screen reader.
 */
export const Render = meta.story(() => (
  <a href="#" className={buttonVariants({ variant: "secondary", size: "sm" })}>
    Login
  </a>
))

/** An arrow that points the way of the text turns with it: `rtl:rotate-180`. */
export const Rtl = meta.story(() => (
  <div dir="rtl" lang="ar" className="flex flex-wrap items-center gap-2">
    <Button variant="outline">زر</Button>
    <Button variant="destructive">حذف</Button>
    <Button variant="outline">
      إرسال <ArrowRightIcon className="rtl:rotate-180" data-icon="inline-end" />
    </Button>
    <Button variant="outline" size="icon" aria-label="إضافة">
      <PlusIcon />
    </Button>
    <Button variant="secondary" disabled>
      <Spinner data-icon="inline-start" /> جاري التحميل
    </Button>
  </div>
))

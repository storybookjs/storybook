import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { Item, ItemContent, ItemMedia, ItemTitle } from "@/components/ui/item"
import { Spinner } from "@/components/ui/spinner"
import { ArrowUpIcon, LoaderIcon } from "lucide-react"

import preview from "#.storybook/preview"

/** An indicator that can be used to show a loading state. */
const meta = preview.meta({ title: "Components/Spinner", component: Spinner })

export const Demo = meta.story(() => (
  <div className="flex w-full max-w-xs flex-col gap-4 [--radius:1rem]">
    <Item variant="muted">
      <ItemMedia>
        <Spinner />
      </ItemMedia>
      <ItemContent>
        <ItemTitle className="line-clamp-1">Processing payment...</ItemTitle>
      </ItemContent>
      <ItemContent className="flex-none justify-end">
        <span className="text-sm tabular-nums">$100.00</span>
      </ItemContent>
    </Item>
  </div>
))

/**
 * You can replace the default spinner icon with any other icon by editing the `Spinner` component.
 *
 * ```tsx showLineNumbers title="components/ui/spinner.tsx"
 * import { cn } from "cn"
 * import { LoaderIcon } from "lucide-react"
 *
 * function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
 *   return (
 *     <LoaderIcon
 *       role="status"
 *       aria-label="Loading"
 *       className={cn("size-4 animate-spin", className)}
 *       {...props}
 *     />
 *   )
 * }
 *
 * export { Spinner }
 * ```
 */
export const Custom = meta.story(() => (
  <div className="flex items-center gap-4">
    <LoaderIcon
      role="status"
      aria-label="Loading"
      className="size-4 animate-spin"
    />
  </div>
))

/** Use the `size-*` utility class to change the size of the spinner. */
export const Size = meta.story(() => (
  <div className="flex items-center gap-6">
    <Spinner className="size-3" />
    <Spinner className="size-4" />
    <Spinner className="size-6" />
    <Spinner className="size-8" />
  </div>
))

/** Add a spinner to a button to indicate a loading state. Place the `<Spinner />` before the label with `data-icon="inline-start"` for a start position, or after the label with `data-icon="inline-end"` for an end position. */
export const SpinnerButton = meta.story(() => (
  <div className="flex flex-col items-center gap-4">
    <Button disabled size="sm">
      <Spinner data-icon="inline-start" />
      Loading...
    </Button>
    <Button variant="outline" disabled size="sm">
      <Spinner data-icon="inline-start" />
      Please wait
    </Button>
    <Button variant="secondary" disabled size="sm">
      <Spinner data-icon="inline-start" />
      Processing
    </Button>
  </div>
))

/** Add a spinner to a badge to indicate a loading state. Place the `<Spinner />` before the label with `data-icon="inline-start"` for a start position, or after the label with `data-icon="inline-end"` for an end position. */
export const SpinnerBadge = meta.story(() => (
  <div className="flex items-center gap-4 [--radius:1.2rem]">
    <Badge>
      <Spinner data-icon="inline-start" />
      Syncing
    </Badge>
    <Badge variant="secondary">
      <Spinner data-icon="inline-start" />
      Updating
    </Badge>
    <Badge variant="outline">
      <Spinner data-icon="inline-start" />
      Processing
    </Badge>
  </div>
))

export const SpinnerInputGroup = meta.story(() => (
  <div className="flex w-full max-w-md flex-col gap-4">
    <InputGroup>
      <InputGroupInput placeholder="Send a message..." disabled />
      <InputGroupAddon align="inline-end">
        <Spinner />
      </InputGroupAddon>
    </InputGroup>
    <InputGroup>
      <InputGroupTextarea placeholder="Send a message..." disabled />
      <InputGroupAddon align="block-end">
        <Spinner /> Validating...
        <InputGroupButton className="ml-auto" variant="default">
          <ArrowUpIcon />
          <span className="sr-only">Send</span>
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  </div>
))

export const SpinnerEmpty = meta.story(() => (
  <Empty className="w-full">
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <Spinner />
      </EmptyMedia>
      <EmptyTitle>Processing your request</EmptyTitle>
      <EmptyDescription>
        Please wait while we process your request. Do not refresh the page.
      </EmptyDescription>
    </EmptyHeader>
    <EmptyContent>
      <Button variant="outline" size="sm">
        Cancel
      </Button>
    </EmptyContent>
  </Empty>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <div
    className="flex w-full max-w-xs flex-col gap-4 [--radius:1rem]"
    dir="rtl"
  >
    <Item variant="muted" dir="rtl">
      <ItemMedia>
        <Spinner />
      </ItemMedia>
      <ItemContent>
        <ItemTitle className="line-clamp-1">جاري معالجة الدفع...</ItemTitle>
      </ItemContent>
      <ItemContent className="flex-none justify-end">
        <span className="text-sm tabular-nums">١٠٠.٠٠ دولار</span>
      </ItemContent>
    </Item>
  </div>
))

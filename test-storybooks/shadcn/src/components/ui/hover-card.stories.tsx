import { Button } from "@/components/ui/button"
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card"

import preview from "#.storybook/preview"

/** For sighted users to preview content available behind a link. */
const meta = preview.meta({
  title: "Components/Hover Card",
  component: HoverCard,
})

export const Demo = meta.story(() => (
  <HoverCard>
    <HoverCardTrigger
      delay={10}
      closeDelay={100}
      render={<Button variant="link" />}
    >
      Hover Here
    </HoverCardTrigger>
    <HoverCardContent className="flex w-64 flex-col gap-0.5">
      <div className="font-semibold">@nextjs</div>
      <div>The React Framework – created and maintained by @vercel.</div>
      <div className="mt-1 text-xs text-muted-foreground">
        Joined December 2021
      </div>
    </HoverCardContent>
  </HoverCard>
))

export const Sides = meta.story(() => (
  <div className="flex flex-wrap justify-center gap-2">
    <HoverCard>
      <HoverCardTrigger
        delay={100}
        closeDelay={100}
        render={<Button variant="outline" className="capitalize" />}
      >
        left
      </HoverCardTrigger>
      <HoverCardContent side="left">
        <div className="flex flex-col gap-1">
          <h4 className="font-medium">Hover Card</h4>
          <p>This hover card appears on the left side of the trigger.</p>
        </div>
      </HoverCardContent>
    </HoverCard>
    <HoverCard>
      <HoverCardTrigger
        delay={100}
        closeDelay={100}
        render={<Button variant="outline" className="capitalize" />}
      >
        top
      </HoverCardTrigger>
      <HoverCardContent side="top">
        <div className="flex flex-col gap-1">
          <h4 className="font-medium">Hover Card</h4>
          <p>This hover card appears on the top side of the trigger.</p>
        </div>
      </HoverCardContent>
    </HoverCard>
    <HoverCard>
      <HoverCardTrigger
        delay={100}
        closeDelay={100}
        render={<Button variant="outline" className="capitalize" />}
      >
        bottom
      </HoverCardTrigger>
      <HoverCardContent side="bottom">
        <div className="flex flex-col gap-1">
          <h4 className="font-medium">Hover Card</h4>
          <p>This hover card appears on the bottom side of the trigger.</p>
        </div>
      </HoverCardContent>
    </HoverCard>
    <HoverCard>
      <HoverCardTrigger
        delay={100}
        closeDelay={100}
        render={<Button variant="outline" className="capitalize" />}
      >
        right
      </HoverCardTrigger>
      <HoverCardContent side="right">
        <div className="flex flex-col gap-1">
          <h4 className="font-medium">Hover Card</h4>
          <p>This hover card appears on the right side of the trigger.</p>
        </div>
      </HoverCardContent>
    </HoverCard>
  </div>
))

/** To enable RTL support in shadcn/ui, see the [RTL configuration guide](/docs/rtl). */
export const Rtl = meta.story(() => (
  <div className="grid gap-4">
    <div className="flex flex-wrap justify-center gap-2">
      <HoverCard>
        <HoverCardTrigger
          delay={10}
          closeDelay={100}
          render={<Button variant="outline" />}
        >
          يسار
        </HoverCardTrigger>
        <HoverCardContent
          side="left"
          className="flex w-64 flex-col gap-1"
          dir="rtl"
        >
          <div className="font-semibold">سماعات لاسلكية</div>
          <div className="text-sm text-muted-foreground">٩٩.٩٩ $</div>
        </HoverCardContent>
      </HoverCard>
      <HoverCard>
        <HoverCardTrigger
          delay={10}
          closeDelay={100}
          render={<Button variant="outline" />}
        >
          أعلى
        </HoverCardTrigger>
        <HoverCardContent
          side="top"
          className="flex w-64 flex-col gap-1"
          dir="rtl"
        >
          <div className="font-semibold">سماعات لاسلكية</div>
          <div className="text-sm text-muted-foreground">٩٩.٩٩ $</div>
        </HoverCardContent>
      </HoverCard>
      <HoverCard>
        <HoverCardTrigger
          delay={10}
          closeDelay={100}
          render={<Button variant="outline" />}
        >
          أسفل
        </HoverCardTrigger>
        <HoverCardContent
          side="bottom"
          className="flex w-64 flex-col gap-1"
          dir="rtl"
        >
          <div className="font-semibold">سماعات لاسلكية</div>
          <div className="text-sm text-muted-foreground">٩٩.٩٩ $</div>
        </HoverCardContent>
      </HoverCard>
      <HoverCard>
        <HoverCardTrigger
          delay={10}
          closeDelay={100}
          render={<Button variant="outline" />}
        >
          يمين
        </HoverCardTrigger>
        <HoverCardContent
          side="right"
          className="flex w-64 flex-col gap-1"
          dir="rtl"
        >
          <div className="font-semibold">سماعات لاسلكية</div>
          <div className="text-sm text-muted-foreground">٩٩.٩٩ $</div>
        </HoverCardContent>
      </HoverCard>
    </div>
    <div className="flex flex-wrap justify-center gap-2">
      <HoverCard>
        <HoverCardTrigger
          delay={10}
          closeDelay={100}
          render={<Button variant="outline" />}
        >
          بداية السطر
        </HoverCardTrigger>
        <HoverCardContent
          side="inline-start"
          className="flex w-64 flex-col gap-1"
          dir="rtl"
        >
          <div className="font-semibold">سماعات لاسلكية</div>
          <div className="text-sm text-muted-foreground">٩٩.٩٩ $</div>
        </HoverCardContent>
      </HoverCard>
      <HoverCard>
        <HoverCardTrigger
          delay={10}
          closeDelay={100}
          render={<Button variant="outline" />}
        >
          نهاية السطر
        </HoverCardTrigger>
        <HoverCardContent
          side="inline-end"
          className="flex w-64 flex-col gap-1"
          dir="rtl"
        >
          <div className="font-semibold">سماعات لاسلكية</div>
          <div className="text-sm text-muted-foreground">٩٩.٩٩ $</div>
        </HoverCardContent>
      </HoverCard>
    </div>
  </div>
))

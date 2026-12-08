import { Markdown } from "@/components/markdown"
import {
  Bubble,
  BubbleContent,
  BubbleGroup,
  BubbleReactions,
} from "@/components/ui/bubble"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { CheckIcon, ChevronDownIcon, InfoIcon } from "lucide-react"
import { toast } from "sonner"

import preview from "#.storybook/preview"

const meta = preview.meta({ title: "Components/Bubble", component: Bubble })

/** A conversation of bubbles: on both sides, grouped, and with reactions. */
export const Demo = meta.story(() => (
  <div className="flex w-full max-w-sm flex-col gap-8 py-12">
    <Bubble align="end">
      <BubbleContent>Hey there! what&apos;s up?</BubbleContent>
    </Bubble>
    <BubbleGroup>
      <Bubble variant="muted">
        <BubbleContent>Hey! Want to see chat bubbles?</BubbleContent>
      </Bubble>
      <Bubble variant="muted">
        <BubbleContent>
          I can group messages, switch sides, and keep the whole thread easy to
          scan.
        </BubbleContent>
        <BubbleReactions role="img" aria-label="Reaction: thumbs up">
          <span>👍</span>
        </BubbleReactions>
      </Bubble>
    </BubbleGroup>
    <Bubble align="end">
      <BubbleContent>Sure. Hit me with your best demo.</BubbleContent>
    </Bubble>
    <Bubble variant="muted">
      <BubbleContent>
        Yes. You are reading a demo that is demoing itself. Very meta. Very
        on-brand.
      </BubbleContent>
      <BubbleReactions
        role="img"
        aria-label="Reactions: thumbs up, fire, eyes, and 2 more"
      >
        <span>👍</span>
        <span>🔥</span>
        <span>👀</span>
        <span>+2</span>
      </BubbleReactions>
    </Bubble>
  </div>
))

/** A bubble sizes to its content, up to 80% of the row. A ghost bubble has no frame and takes the whole row. */
export const Variants = meta.story(() => (
  <div className="flex w-full max-w-sm flex-col gap-12 py-12">
    <Bubble>
      <BubbleContent>This is the default primary bubble.</BubbleContent>
    </Bubble>
    <Bubble variant="secondary" align="end">
      <BubbleContent>This is the secondary variant.</BubbleContent>
    </Bubble>
    <Bubble variant="muted">
      <BubbleContent>
        This one is muted. It uses a lower emphasis color for the chat bubble.
      </BubbleContent>
      <BubbleReactions role="img" aria-label="Reaction: thumbs up">
        <span>👍</span>
      </BubbleReactions>
    </Bubble>
    <Bubble variant="tinted" align="end">
      <BubbleContent>
        This one is tinted. The tint is a softer color derived from the primary
        color.
      </BubbleContent>
    </Bubble>
    <Bubble variant="outline">
      <BubbleContent>We can also use an outlined variant.</BubbleContent>
    </Bubble>
    <Bubble variant="destructive" align="end">
      <BubbleContent>Or a destructive variant with a reaction.</BubbleContent>
      <BubbleReactions role="img" aria-label="Reaction: fire">
        <span>🔥</span>
      </BubbleReactions>
    </Bubble>
    <Bubble variant="ghost">
      <BubbleContent>
        <Markdown>{`Ghost bubbles work for assistant text, **markdown**, and other content that should not be framed.

This is perfect for assistant messages that should not have a frame and can take the full width of the container. You can also render \`code\` in it.

Ghost bubbles are full width and can take the full width of the container.
`}</Markdown>
      </BubbleContent>
    </Bubble>
  </div>
))

/** In a chat, align the Message around the bubble rather than the bubble itself. */
export const Alignment = meta.story(() => (
  <div className="flex w-full max-w-sm flex-col gap-8 py-12">
    <Bubble variant="muted">
      <BubbleContent>
        This bubble is aligned to the start. This is the default alignment.
      </BubbleContent>
    </Bubble>
    <Bubble align="end">
      <BubbleContent>
        This bubble is aligned to the end. Use this for user messages.
      </BubbleContent>
    </Bubble>
  </div>
))

/** Consecutive bubbles from one sender. Each bubble takes the align, not the group. */
export const GroupDemo = meta.story(() => (
  <div className="flex w-full max-w-sm flex-col gap-8 py-12">
    <Bubble variant="muted">
      <BubbleContent>Can you tell me what&apos;s the issue?</BubbleContent>
    </Bubble>
    <BubbleGroup>
      <Bubble align="end">
        <BubbleContent>You tell me!</BubbleContent>
      </Bubble>
      <Bubble align="end">
        <BubbleContent>It worked yesterday. You broke it!</BubbleContent>
      </Bubble>
      <Bubble align="end">
        <BubbleContent>Find the bug and fix it.</BubbleContent>
        <BubbleReactions aria-label="Reactions: eyes" align="start">
          <span>👀</span>
        </BubbleReactions>
      </Bubble>
    </BubbleGroup>
    <Bubble variant="muted">
      <BubbleContent>
        Want me to diff yesterday&apos;s you against today&apos;s you? It&apos;s
        a bit embarrassing.
      </BubbleContent>
    </Bubble>
  </div>
))

/** The render prop of BubbleContent makes a bubble a real button or link. */
export const LinkButton = meta.story(() => (
  <div className="flex w-full max-w-sm flex-col gap-8 py-12">
    <Bubble variant="muted">
      <BubbleContent>How can I help you today?</BubbleContent>
    </Bubble>
    <BubbleGroup>
      <Bubble variant="tinted" align="end">
        <BubbleContent
          render={
            <button onClick={() => toast("You clicked forgot password")} />
          }
        >
          I forgot my password
        </BubbleContent>
      </Bubble>
      <Bubble variant="tinted" align="end">
        <BubbleContent
          render={
            <button
              onClick={() => toast("You clicked help with subscription")}
            />
          }
        >
          I need help with my subscription
        </BubbleContent>
      </Bubble>
      <Bubble variant="tinted" align="end">
        <BubbleContent
          render={
            <button
              onClick={() =>
                toast("You clicked something else. Talk to a human.")
              }
            />
          }
        >
          Something else. Talk to a human.
        </BubbleContent>
      </Bubble>
    </BubbleGroup>
  </div>
))

/** Reactions overlap the edge of the bubble, so its rows need room between them. side and align place them. */
export const Reactions = meta.story(() => (
  <div className="flex w-full max-w-sm flex-col gap-12 py-12">
    <Bubble variant="muted" align="end">
      <BubbleContent>
        I don&apos;t need tests, I know my code works.
      </BubbleContent>
      <BubbleReactions
        align="start"
        role="img"
        aria-label="Reactions: thumbs up, surprised"
      >
        <span>👍</span>
        <span>😮</span>
      </BubbleReactions>
    </Bubble>
    <Bubble variant="muted">
      <BubbleContent>
        Bold. Fine I&apos;ll add some tests. I&apos;ll let you know when
        they&apos;re done.
      </BubbleContent>
      <BubbleReactions
        role="img"
        aria-label="Reactions: eyes, rocket, and 2 more"
      >
        <span>👀</span>
        <span>🚀</span>
        <span>+2</span>
      </BubbleReactions>
    </Bubble>
    <Bubble variant="default" align="end">
      <BubbleContent>
        Tests passed on the first try. All 142 of them. Looking good!
      </BubbleContent>
      <BubbleReactions
        side="top"
        align="start"
        role="img"
        aria-label="Reactions: party popper, clapping hands"
      >
        <span>🎉</span>
        <span>👏</span>
      </BubbleReactions>
    </Bubble>
    <Bubble variant="destructive">
      <BubbleContent>Are you sure I can run this command?</BubbleContent>
      <BubbleReactions>
        <Button
          variant="ghost"
          size="xs"
          onClick={() => toast.success("You clicked yes, running command...")}
        >
          Yes, run it
        </Button>
      </BubbleReactions>
    </Bubble>
  </div>
))

/** Long content in a Collapsible: the rest of it shows on demand. */
export const BubbleCollapsible = meta.story(() => (
  <div className="flex w-full max-w-sm flex-col gap-8 py-12">
    <Bubble variant="muted">
      <BubbleContent>How can I help you today?</BubbleContent>
    </Bubble>
    <Bubble variant="muted" align="end">
      <BubbleContent>
        <Collapsible className="flex flex-col gap-3">
          <p>
            The accessibility review found two focus states that were visually
            too subtle in dark mode.
          </p>
          <CollapsibleContent className="flex flex-col gap-3">
            <p>
              I checked the dialog, menu, and drawer paths because each one
              renders focusable controls inside a layered surface.
            </p>
            <p>
              The dialog and drawer are fine. The menu needs the hover and focus
              tokens split so keyboard focus stays visible when the pointer is
              not involved.
            </p>
            <p>
              I also recommend keeping the change in the style file instead of
              the primitive so the other themes can choose their own focus
              treatment later.
            </p>
          </CollapsibleContent>
          <CollapsibleTrigger
            render={
              <Button
                variant="link"
                className="gap-1 self-start p-0 text-muted-foreground"
              />
            }
          >
            <span className="group-data-panel-open/button:hidden">
              Show more
            </span>
            <span className="hidden group-data-panel-open/button:inline">
              Show less
            </span>
            <ChevronDownIcon
              data-icon="inline-end"
              className="group-data-panel-open/button:rotate-180"
            />
          </CollapsibleTrigger>
        </Collapsible>
      </BubbleContent>
    </Bubble>
  </div>
))

/** A tooltip on the bubble tells when it was read. */
export const BubbleTooltip = meta.story({
  render: () => (
    <div className="flex w-full max-w-sm flex-col gap-4 py-12">
      <Bubble variant="secondary">
        <BubbleContent>Did you remove the stale route?</BubbleContent>
      </Bubble>
      <Bubble align="end">
        <BubbleContent>Yes, removed it from the registry.</BubbleContent>
        <BubbleReactions>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button variant="ghost" size="icon-xs" aria-label="Read" />
              }
            >
              <CheckIcon />
            </TooltipTrigger>
            <TooltipContent>Read on Jan 5, 2026 at 4:32 PM</TooltipContent>
          </Tooltip>
        </BubbleReactions>
      </Bubble>
    </div>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.hover(canvas.getByRole("button", { name: "Read" }))
  },
})

/** A popover holds the whole error of a failed command. */
export const BubblePopover = meta.story({
  render: () => (
    <div className="flex w-full max-w-sm flex-col gap-4 py-12">
      <Bubble align="end">
        <BubbleContent>Run the build script.</BubbleContent>
      </Bubble>
      <Bubble variant="destructive">
        <BubbleContent>Failed to run the command.</BubbleContent>
        <BubbleReactions>
          <Popover>
            <PopoverTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Show error details"
                  className="aria-expanded:text-destructive"
                />
              }
            >
              <InfoIcon />
            </PopoverTrigger>
            <PopoverContent>
              <PopoverHeader>
                <PopoverTitle className="text-sm">
                  Command failed with exit code 1
                </PopoverTitle>
                <PopoverDescription className="text-sm">
                  ENOENT: no such file or directory, open pnpm-lock.yaml
                </PopoverDescription>
              </PopoverHeader>
            </PopoverContent>
          </Popover>
        </BubbleReactions>
      </Bubble>
    </div>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Show error details" })
    )
  },
})

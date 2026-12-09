import { Markdown } from "@/components/markdown"
import {
  Bubble,
  BubbleContent,
  BubbleGroup,
  BubbleReactions,
} from "@/components/ui/bubble"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleTrigger } from "@/components/ui/collapsible"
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
import * as React from "react"
import { toast } from "sonner"

import preview from "#.storybook/preview"

/**
 * Displays conversational content in a message bubble. Supports variants, alignment, grouping, reactions, and collapsible content.
 *
 * The `Bubble` component displays framed conversational content. Use it for chat text, short structured output, quoted replies, suggestions, and reactions.
 *
 * For full-featured chat interfaces, use the [`Message`](/docs/components/message) component. `Bubble` is intentionally scoped to the bubble surface. Place avatars, names, timestamps, metadata, and message-level actions in [`Message`](/docs/components/message).
 */
const meta = preview.meta({ title: "Components/Bubble", component: Bubble })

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

/**
 * Use `variant` to change the visual treatment of the bubble.
 *
 * | Variant       | Description                                            |
 * | ------------- | ------------------------------------------------------ |
 * | `default`     | A strong primary bubble, usually for the current user. |
 * | `secondary`   | The standard neutral bubble for conversation content.  |
 * | `muted`       | A lower-emphasis bubble for quiet supporting content.  |
 * | `tinted`      | A subtle primary-tinted bubble.                        |
 * | `outline`     | A bordered bubble for secondary or rich content.       |
 * | `ghost`       | Unframed content for assistant text or rich content.   |
 * | `destructive` | A destructive bubble for error or failed actions.      |
 *
 * A bubble sizes to its content, up to 80% of the container width. The `ghost` variant removes the max-width so assistant text and rich content can span the full row.
 */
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

/**
 * Use `align` on `Bubble` to align the bubble to the start or end of the conversation.
 *
 * | align   | Description                                        |
 * | ------- | -------------------------------------------------- |
 * | `start` | Align the bubble to the start of the conversation. |
 * | `end`   | Align the bubble to the end of the conversation.   |
 *
 * **Note:** When building chat interfaces, you probably want to use alignment on the `Message` component itself, not the `Bubble` component. You can use the `role` prop on the `Message` component to automatically align the bubble to the start or end of the conversation.
 */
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

/**
 * Use `BubbleGroup` to group consecutive bubbles from the same sender. Note the `align` prop should be set on the `Bubble` component itself, not the `BubbleGroup` component.
 *
 * ```text
 * BubbleGroup
 * ├── Bubble
 * │   └── BubbleContent
 * └── Bubble
 *     └── BubbleContent
 * ```
 */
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

/**
 * You can turn a bubble into a link or button by using the `render` prop on `BubbleContent`.
 *
 * ```tsx showLineNumbers
 * import { Bubble, BubbleContent } from "@/components/ui/bubble"
 *
 * export function BubbleLinkDemo() {
 *   return (
 *     <Bubble variant="muted">
 *       <BubbleContent render={<button />}>Click here</BubbleContent>
 *     </Bubble>
 *   )
 * }
 * ```
 */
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

/** Use `BubbleReactions` for bubble reactions. You can use it to display reactions or quick action buttons. Use `side` and `align` to position the row — `side="top"` anchors it to the upper edge. Reactions overlap the bubble edge, so leave vertical space between rows — the examples below use a larger `gap` for this reason. */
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

/** Long bubble content can be composed with [`Collapsible`](/docs/components/collapsible) to allow for a show more or show less interaction. Use the `CollapsibleTrigger` component to trigger the collapsible content. */
export const BubbleCollapsible = meta.story(() => {
  const [open, setOpen] = React.useState(false)

  return (
    <div className="flex w-full max-w-sm flex-col gap-8 py-12">
      <Bubble variant="muted">
        <BubbleContent>How can I help you today?</BubbleContent>
      </Bubble>

      <Bubble variant="muted" align="end">
        <BubbleContent className="whitespace-pre-line">
          <Collapsible open={open} onOpenChange={setOpen}>
            <div>
              {open
                ? `The accessibility review found two focus states that were visually too subtle in dark mode.

I checked the dialog, menu, and drawer paths because each one renders focusable controls inside a layered surface.

The dialog and drawer are fine. The menu needs the hover and focus tokens split so keyboard focus stays visible when the pointer is not involved.

I also recommend keeping the change in the style file instead of the primitive so the other themes can choose their own focus treatment later.`
                : `The accessibility review found two focus states that were visually too subtle in dark mode.

I checked the dialog, menu, and drawer paths because each one renders focusable control...`}
            </div>
            <CollapsibleTrigger
              render={
                <Button
                  variant="link"
                  className="gap-1 p-0 text-muted-foreground"
                />
              }
            >
              {open ? "Show less" : "Show more"}
              <ChevronDownIcon
                data-icon="inline-end"
                className="group-data-panel-open/button:rotate-180"
              />
            </CollapsibleTrigger>
          </Collapsible>
        </BubbleContent>
      </Bubble>
    </div>
  )
})

/** Wrap a bubble in a [`Tooltip`](/docs/components/tooltip) to reveal metadata on hover, such as when a message was read. */
export const BubbleTooltip = meta.story(() => (
  <div className="flex w-full max-w-sm flex-col gap-4 py-12">
    <Bubble variant="secondary">
      <BubbleContent>Did you remove the stale route?</BubbleContent>
    </Bubble>
    <Bubble align="end">
      <BubbleContent>Yes, removed it from the registry.</BubbleContent>
      <BubbleReactions>
        <Tooltip>
          <TooltipTrigger render={<Button variant="ghost" size="icon-xs" />}>
            <CheckIcon />
          </TooltipTrigger>
          <TooltipContent>Read on Jan 5, 2026 at 4:32 PM</TooltipContent>
        </Tooltip>
      </BubbleReactions>
    </Bubble>
  </div>
))

/** Pair a bubble with a [`Popover`](/docs/components/popover) to surface more information on demand, such as the full error message for a failed action. */
export const BubblePopover = meta.story(() => (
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
))

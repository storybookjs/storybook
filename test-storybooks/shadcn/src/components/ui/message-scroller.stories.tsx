import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
} from "@/components/ui/input-group"
import { Marker, MarkerContent } from "@/components/ui/marker"
import { Message, MessageContent, MessageHeader } from "@/components/ui/message"
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
  useMessageScroller,
  useMessageScrollerScrollable,
  useMessageScrollerVisibility,
} from "@/components/ui/message-scroller"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  MESSAGE_ANIMATIONS,
  type MessageAnimationId,
} from "@/lib/message-animations"
import {
  ArrowUpIcon,
  GlobeIcon,
  ImageIcon,
  MessageCircleDashedIcon,
  PaperclipIcon,
  PlusIcon,
  RotateCwIcon,
  TelescopeIcon,
} from "lucide-react"
import { motion } from "motion/react"
import * as React from "react"
import { toast } from "sonner"

import preview from "#.storybook/preview"

const meta = preview.meta({
  title: "Components/Message Scroller",
  component: MessageScroller,
})

/** Each question the reader sends settles near the top as a new turn, and its answer streams in below it. The button at the bottom returns to the latest message. */
export const Demo = meta.story(() => {
  const [sent, setSent] = React.useState(0)
  // The answer to the last question streams in, a few characters at a time.
  const [streamed, setStreamed] = React.useState(0)
  React.useEffect(() => {
    setStreamed(0)
    const timer = setInterval(
      () => setStreamed((length) => Math.min(length + 3, 1000)),
      20
    )
    return () => clearInterval(timer)
  }, [sent])

  return (
    <MessageScrollerProvider>
      <div className="relative flex flex-col gap-4">
        <Card className="mx-auto h-140 w-full max-w-sm gap-0">
          <CardHeader className="gap-1 border-b">
            <CardTitle>New Chat</CardTitle>
            <CardDescription>How can I help you today?</CardDescription>
            <CardAction>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label="Reset conversation"
                      disabled={sent === 0}
                      onClick={() => setSent(0)}
                    />
                  }
                >
                  <RotateCwIcon />
                </TooltipTrigger>
                <TooltipContent>
                  <p>Reset</p>
                </TooltipContent>
              </Tooltip>
            </CardAction>
          </CardHeader>
          <CardContent className="flex-1 overflow-hidden p-0">
            {sent === 0 ? (
              <Empty className="h-full">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <MessageCircleDashedIcon />
                  </EmptyMedia>
                  <EmptyTitle>Morning, shadcn!</EmptyTitle>
                  <EmptyDescription>
                    What are we working on today? Press send to start a new
                    conversation
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <MessageScroller>
                <MessageScrollerViewport>
                  <MessageScrollerContent className="p-(--card-spacing)">
                    {sent >= 1 && (
                      <>
                        <MessageScrollerItem
                          messageId="question-1"
                          scrollAnchor
                        >
                          <Message align="end">
                            <MessageContent>
                              <Bubble variant="muted">
                                <BubbleContent>
                                  I&apos;m building a chat for our app and the
                                  scroll behavior is driving me nuts. Every time
                                  the AI streams a reply, the whole thread jumps
                                  around.
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                        <MessageScrollerItem messageId="answer-1">
                          <Message>
                            <MessageContent>
                              <Bubble variant="ghost">
                                <BubbleContent className="whitespace-pre-wrap">
                                  {"That's the classic streaming scroll problem. Wrap your message list in `MessageScroller` and turn on `autoScroll` — the viewport pins to the bottom as tokens arrive, so users always see the latest text land in place.\n\nThe important part: it only auto-scrolls while the reader is already at the bottom. The moment they scroll up to read something earlier, auto-scroll backs off and their position is preserved. You get smooth streaming without fighting the user's intent.".slice(
                                    0,
                                    sent === 1 ? streamed : undefined
                                  )}
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                      </>
                    )}
                    {sent >= 2 && (
                      <>
                        <MessageScrollerItem
                          messageId="question-2"
                          scrollAnchor
                        >
                          <Message align="end">
                            <MessageContent>
                              <Bubble variant="muted">
                                <BubbleContent>
                                  Okay, but when someone sends a new message the
                                  view still feels jarring — like the whole
                                  conversation reloads from the top.
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                        <MessageScrollerItem messageId="answer-2">
                          <Message>
                            <MessageContent>
                              <Bubble variant="ghost">
                                <BubbleContent className="whitespace-pre-wrap">
                                  {"MessageScrollerItem fixes that with turn anchoring. Set `scrollAnchor` on the turn that should settle near the top instead of blindly snapping to the document bottom.\n\nIt also leaves a small peek of the previous exchange visible above the anchor, so context isn't lost. The reply starts in view without that disorienting jump you get from a plain overflow container.".slice(
                                    0,
                                    sent === 2 ? streamed : undefined
                                  )}
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                      </>
                    )}
                    {sent >= 3 && (
                      <>
                        <MessageScrollerItem
                          messageId="question-3"
                          scrollAnchor
                        >
                          <Message align="end">
                            <MessageContent>
                              <Bubble variant="muted">
                                <BubbleContent>
                                  And if they&apos;ve scrolled up to re-read an
                                  older answer? I don&apos;t want to yank them
                                  back down.
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                        <MessageScrollerItem messageId="answer-3">
                          <Message>
                            <MessageContent>
                              <Bubble variant="ghost">
                                <BubbleContent className="whitespace-pre-wrap">
                                  {"You won't. Auto-scroll only runs when the viewport is already pinned to the bottom, so scrolling up is a deliberate opt-out — their place in the thread stays put even as new tokens keep arriving below.\n\nWhen there is content they haven't seen yet, `MessageScrollerButton` appears at the bottom of the viewport. One tap jumps them back to the newest message and re-engages auto-scroll. Same pattern as Slack or iMessage: quiet when you're caught up, helpful when you're not.".slice(
                                    0,
                                    sent === 3 ? streamed : undefined
                                  )}
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                      </>
                    )}
                    {sent >= 4 && (
                      <>
                        <MessageScrollerItem
                          messageId="question-4"
                          scrollAnchor
                        >
                          <Message align="end">
                            <MessageContent>
                              <Bubble variant="muted">
                                <BubbleContent>
                                  Last one — does this work with assistive tech?
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                        <MessageScrollerItem messageId="answer-4">
                          <Message>
                            <MessageContent>
                              <Bubble variant="ghost">
                                <BubbleContent className="whitespace-pre-wrap">
                                  {'`MessageScrollerContent` sets `role="log"` and `aria-relevant="additions"` by default, so screen readers announce new messages as they stream in.\n\nThe scroll button is a real `<button>` with an sr-only label, and it\'s removed from the tab order when you\'re already at the bottom — no ghost focus stops.'.slice(
                                    0,
                                    sent === 4 ? streamed : undefined
                                  )}
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                      </>
                    )}
                  </MessageScrollerContent>
                </MessageScrollerViewport>
                <MessageScrollerButton />
              </MessageScroller>
            )}
          </CardContent>
          <CardFooter className="flex-col gap-2">
            <form
              onSubmit={(event) => {
                event.preventDefault()
                setSent(sent + 1)
              }}
              className="w-full"
            >
              <InputGroup>
                <div className="h-14 w-full px-3 py-2.5 text-muted-foreground">
                  {sent < 4
                    ? "Press send to ask the next question."
                    : "No messages queued. Reset the conversation."}
                </div>
                <InputGroupAddon align="block-end" className="pt-1">
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <InputGroupButton
                          aria-label="Add files"
                          type="button"
                          size="icon-sm"
                          variant="outline"
                        />
                      }
                    >
                      <PlusIcon />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      side="top"
                      className="w-44"
                    >
                      <DropdownMenuItem>
                        <PaperclipIcon />
                        Add Photos & Files
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem>
                        <ImageIcon />
                        Create Image
                      </DropdownMenuItem>
                      <DropdownMenuItem>
                        <TelescopeIcon />
                        Deep Research
                      </DropdownMenuItem>
                      <DropdownMenuItem>
                        <GlobeIcon />
                        Web Search
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <InputGroupButton
                    type="submit"
                    variant="default"
                    size="icon-sm"
                    disabled={sent === 4}
                    className="ml-auto"
                  >
                    <ArrowUpIcon />
                    <span className="sr-only">Send</span>
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
            </form>
          </CardFooter>
        </Card>
        <div className="px-0.5 text-center text-xs text-muted-foreground">
          Demo is read only. Press send to send messages.
        </div>
      </div>
    </MessageScrollerProvider>
  )
})

/** scrollAnchor marks the row that starts a turn: a new one settles near the top. Any row can be the anchor, whatever its role. */
export const Anchoring = meta.story(() => {
  const [anchorRole, setAnchorRole] = React.useState<"user" | "assistant">(
    "user"
  )
  const [sent, setSent] = React.useState(0)
  return (
    <div className="relative flex flex-col gap-4">
      <Card className="mx-auto h-140 w-full max-w-sm gap-0">
        <CardHeader className="border-b">
          <CardTitle>Anchoring Turns</CardTitle>
          <CardDescription>
            Choose which role settles near the top edge.
          </CardDescription>
          <CardAction>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Reset anchored turns"
              disabled={sent === 0}
              onClick={() => setSent(0)}
            >
              <RotateCwIcon />
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="min-h-0 flex-1 overflow-hidden p-0">
          {sent === 0 ? (
            <Empty className="h-full">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <MessageCircleDashedIcon />
                </EmptyMedia>
                <EmptyTitle>No anchored messages yet</EmptyTitle>
                <EmptyDescription>
                  Send the first message to see the selected role anchor.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <MessageScrollerProvider>
              <MessageScroller>
                <MessageScrollerViewport>
                  <MessageScrollerContent className="p-(--card-spacing)">
                    {sent >= 1 && (
                      <MessageScrollerItem
                        messageId="anchor-1"
                        scrollAnchor={anchorRole === "user"}
                      >
                        <Message align="end">
                          <MessageContent>
                            <Bubble variant="muted">
                              <BubbleContent>
                                Can you show me how anchoring behaves when a new
                                prompt starts the turn?
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    )}
                    {sent >= 2 && (
                      <MessageScrollerItem
                        messageId="anchor-2"
                        scrollAnchor={anchorRole === "assistant"}
                      >
                        <Message>
                          <MessageContent>
                            <Bubble variant="ghost">
                              <BubbleContent>
                                Append the user prompt first, then append the
                                assistant response. With User selected, the
                                prompt settles near the top and the assistant
                                response fills in below it.
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    )}
                    {sent >= 3 && (
                      <MessageScrollerItem
                        messageId="anchor-3"
                        scrollAnchor={anchorRole === "user"}
                      >
                        <Message align="end">
                          <MessageContent>
                            <Bubble variant="muted">
                              <BubbleContent>
                                What changes when assistant messages are the
                                anchor?
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    )}
                    {sent >= 4 && (
                      <MessageScrollerItem
                        messageId="anchor-4"
                        scrollAnchor={anchorRole === "assistant"}
                      >
                        <Message>
                          <MessageContent>
                            <Bubble variant="ghost">
                              <BubbleContent>
                                Now each assistant response is the item
                                `MessageScroller` keeps in view. This is useful
                                when the reply is the moment you want readers to
                                land on after each turn.
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    )}
                    {sent >= 5 && (
                      <MessageScrollerItem
                        messageId="anchor-5"
                        scrollAnchor={anchorRole === "user"}
                      >
                        <Message align="end">
                          <MessageContent>
                            <Bubble variant="muted">
                              <BubbleContent>
                                Can I switch roles and keep adding turns?
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    )}
                    {sent >= 6 && (
                      <MessageScrollerItem
                        messageId="anchor-6"
                        scrollAnchor={anchorRole === "assistant"}
                      >
                        <Message>
                          <MessageContent>
                            <Bubble variant="ghost">
                              <BubbleContent>
                                Yes. The next appended message with the selected
                                role becomes the anchor, so you can compare user
                                and assistant anchoring without resetting the
                                demo.
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    )}
                  </MessageScrollerContent>
                </MessageScrollerViewport>
                <MessageScrollerButton />
              </MessageScroller>
            </MessageScrollerProvider>
          )}
        </CardContent>
        <CardFooter>
          <ToggleGroup
            aria-label="Select scroll anchor role"
            value={[anchorRole]}
            onValueChange={(value) => {
              setAnchorRole(value[0] === "assistant" ? "assistant" : "user")
              setSent(0)
            }}
          >
            <ToggleGroupItem value="user" aria-label="Anchor user messages">
              User
            </ToggleGroupItem>
            <ToggleGroupItem
              value="assistant"
              aria-label="Anchor assistant messages"
            >
              Assistant
            </ToggleGroupItem>
          </ToggleGroup>
          <Button
            type="button"
            size="icon"
            className="ml-auto"
            disabled={sent === 6}
            onClick={() => setSent(sent + 1)}
          >
            <ArrowUpIcon />
            <span className="sr-only">Send Message</span>
          </Button>
        </CardFooter>
      </Card>
      <div className="mx-auto max-w-xs px-0.5 text-center text-xs text-muted-foreground">
        Toggle the anchor role, then send messages to compare where turns
        settle.
      </div>
    </div>
  )
})

/** In a group chat a marker, such as someone joining, can start the turn: anchoring does not depend on the role of a row. */
export const GroupChat = meta.story(() => {
  const [rocky, setRocky] = React.useState<"away" | "joined" | "replied">(
    "away"
  )
  return (
    <div className="relative flex flex-col gap-4">
      <Card className="mx-auto h-140 w-full max-w-sm gap-0">
        <CardHeader className="gap-1 border-b">
          <CardTitle>Group Chat</CardTitle>
          <CardDescription>
            A group chat with several participants and an assistant. The Marker
            is marked as a turn.
          </CardDescription>
          <CardAction>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Reset conversation"
                    disabled={rocky === "away"}
                    onClick={() => setRocky("away")}
                  />
                }
              >
                <RotateCwIcon />
              </TooltipTrigger>
              <TooltipContent>
                <p>Reset</p>
              </TooltipContent>
            </Tooltip>
          </CardAction>
        </CardHeader>
        <CardContent className="min-h-0 flex-1 p-0">
          <MessageScrollerProvider>
            <MessageScroller>
              <MessageScrollerViewport>
                <MessageScrollerContent className="p-(--card-spacing)">
                  <MessageScrollerItem messageId="group-1">
                    <Message align="end">
                      <MessageContent>
                        <Bubble variant="muted">
                          <BubbleContent>
                            @mary, the astrophage line keeps matching Venus
                            energy output. Can you check my math?
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="group-2">
                    <Message>
                      <MessageContent>
                        <MessageHeader>Mary (Agent)</MessageHeader>
                        <Bubble variant="ghost">
                          <BubbleContent>
                            Yes. Confirmed. The curve points to a microorganism
                            harvesting stellar energy and breeding near carbon
                            dioxide. If @rocky agrees, this is the clue we need.
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="group-3" scrollAnchor>
                    <Message align="end">
                      <MessageContent>
                        <Bubble variant="muted">
                          <BubbleContent>ping @rocky</BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  {rocky !== "away" && (
                    <MessageScrollerItem messageId="group-4" scrollAnchor>
                      <Marker variant="separator">
                        <MarkerContent>Rocky has joined the chat</MarkerContent>
                      </Marker>
                    </MessageScrollerItem>
                  )}
                  {rocky === "replied" && (
                    <MessageScrollerItem messageId="group-5">
                      <Message>
                        <MessageContent>
                          <MessageHeader>Rocky</MessageHeader>
                          <Bubble variant="tinted">
                            <BubbleContent>
                              Amaze. Astrophage eats light, makes heat, goes to
                              carbon dioxide. Rocky has fuel model. Grace is
                              smart.
                            </BubbleContent>
                          </Bubble>
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                  )}
                </MessageScrollerContent>
              </MessageScrollerViewport>
              <MessageScrollerButton />
            </MessageScroller>
          </MessageScrollerProvider>
        </CardContent>
        <CardFooter className="flex flex-col items-center gap-2 border-t">
          <Button
            type="button"
            disabled={rocky === "replied"}
            onClick={() => setRocky(rocky === "away" ? "joined" : "replied")}
            className="w-full"
            variant="secondary"
          >
            {rocky === "away" ? "Add Rocky" : "Send Message as Rocky"}
          </Button>
          <p className="text-xs text-muted-foreground">
            {rocky === "away"
              ? "This will create a marker and make it the anchor"
              : "Now send Rocky's reply into the conversation"}
          </p>
        </CardFooter>
      </Card>
      <div className="mx-auto max-w-sm px-0.5 text-center text-xs text-balance text-muted-foreground">
        When a user joins, a marker is created. scrollAnchor on the marker marks
        it as the next turn
      </div>
    </div>
  )
})

/** scrollPreviousItemPeek keeps a slice of the previous turn in view above a new one, so the thread reads as one. */
export const PreviousContext = meta.story(() => {
  const [sent, setSent] = React.useState(1)
  const [peek, setPeek] = React.useState(64)
  return (
    <MessageScrollerProvider scrollMargin={24} scrollPreviousItemPeek={peek}>
      <div className="relative flex flex-col gap-4">
        <Card className="mx-auto h-140 w-full max-w-sm gap-0">
          <CardHeader className="gap-1 border-b">
            <CardTitle>Keeping Context Visible</CardTitle>
            <CardDescription>
              New turns keep part of the previous reply in view.
            </CardDescription>
            <CardAction>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label="Reset context example"
                      disabled={sent === 1}
                      onClick={() => {
                        setSent(1)
                        setPeek(64)
                      }}
                    />
                  }
                >
                  <RotateCwIcon />
                </TooltipTrigger>
                <TooltipContent>
                  <p>Reset</p>
                </TooltipContent>
              </Tooltip>
            </CardAction>
          </CardHeader>
          <CardContent className="flex-1 overflow-hidden p-0">
            <MessageScroller>
              <MessageScrollerViewport>
                <MessageScrollerContent className="p-(--card-spacing)">
                  {sent >= 1 && (
                    <>
                      <MessageScrollerItem messageId="question-1" scrollAnchor>
                        <Message align="end">
                          <MessageContent>
                            <Bubble variant="muted">
                              <BubbleContent>
                                I&apos;m building a chat for our app and the
                                scroll behavior is driving me nuts. Every time
                                the AI streams a reply, the whole thread jumps
                                around.
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                      <MessageScrollerItem messageId="answer-1">
                        <Message>
                          <MessageContent>
                            <Bubble variant="ghost">
                              <BubbleContent className="space-y-2">
                                <p>
                                  That&apos;s the classic streaming scroll
                                  problem. Wrap your message list in
                                  `MessageScroller` and turn on `autoScroll` —
                                  the viewport pins to the bottom as tokens
                                  arrive, so users always see the latest text
                                  land in place.
                                </p>
                                <p>
                                  The important part: it only auto-scrolls while
                                  the reader is already at the bottom. The
                                  moment they scroll up to read something
                                  earlier, auto-scroll backs off and their
                                  position is preserved. You get smooth
                                  streaming without fighting the user&apos;s
                                  intent.
                                </p>
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    </>
                  )}
                  {sent >= 2 && (
                    <>
                      <MessageScrollerItem messageId="question-2" scrollAnchor>
                        <Message align="end">
                          <MessageContent>
                            <Bubble variant="muted">
                              <BubbleContent>
                                Okay, but when someone sends a new message the
                                view still feels jarring — like the whole
                                conversation reloads from the top.
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                      <MessageScrollerItem messageId="answer-2">
                        <Message>
                          <MessageContent>
                            <Bubble variant="ghost">
                              <BubbleContent className="space-y-2">
                                <p>
                                  MessageScrollerItem fixes that with turn
                                  anchoring. Set `scrollAnchor` on the turn that
                                  should settle near the top instead of blindly
                                  snapping to the document bottom.
                                </p>
                                <p>
                                  It also leaves a small peek of the previous
                                  exchange visible above the anchor, so context
                                  isn&apos;t lost. The reply starts in view
                                  without that disorienting jump you get from a
                                  plain overflow container.
                                </p>
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    </>
                  )}
                  {sent >= 3 && (
                    <>
                      <MessageScrollerItem messageId="question-3" scrollAnchor>
                        <Message align="end">
                          <MessageContent>
                            <Bubble variant="muted">
                              <BubbleContent>
                                And if they&apos;ve scrolled up to re-read an
                                older answer? I don&apos;t want to yank them
                                back down.
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                      <MessageScrollerItem messageId="answer-3">
                        <Message>
                          <MessageContent>
                            <Bubble variant="ghost">
                              <BubbleContent className="space-y-2">
                                <p>
                                  You won&apos;t. Auto-scroll only runs when the
                                  viewport is already pinned to the bottom, so
                                  scrolling up is a deliberate opt-out — their
                                  place in the thread stays put even as new
                                  tokens keep arriving below.
                                </p>
                                <p>
                                  When there is content they haven&apos;t seen
                                  yet, `MessageScrollerButton` appears at the
                                  bottom of the viewport. One tap jumps them
                                  back to the newest message and re-engages
                                  auto-scroll. Same pattern as Slack or
                                  iMessage: quiet when you&apos;re caught up,
                                  helpful when you&apos;re not.
                                </p>
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    </>
                  )}
                  {sent >= 4 && (
                    <>
                      <MessageScrollerItem messageId="question-4" scrollAnchor>
                        <Message align="end">
                          <MessageContent>
                            <Bubble variant="muted">
                              <BubbleContent>
                                Last one — does this work with assistive tech?
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                      <MessageScrollerItem messageId="answer-4">
                        <Message>
                          <MessageContent>
                            <Bubble variant="ghost">
                              <BubbleContent className="space-y-2">
                                <p>
                                  {
                                    '`MessageScrollerContent` sets `role="log"` and `aria-relevant="additions"` by default, so screen readers announce new messages as they stream in.'
                                  }
                                </p>
                                <p>
                                  {
                                    "The scroll button is a real `<button>` with an sr-only label, and it's removed from the tab order when you're already at the bottom — no ghost focus stops."
                                  }
                                </p>
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    </>
                  )}
                </MessageScrollerContent>
              </MessageScrollerViewport>
              <MessageScrollerButton />
            </MessageScroller>
          </CardContent>
          <CardFooter className="flex-col gap-2">
            <form
              onSubmit={(event) => {
                event.preventDefault()
                setSent(sent + 1)
              }}
              className="w-full"
            >
              <InputGroup>
                <div className="h-14 w-full px-3 py-2.5 text-muted-foreground">
                  {sent < 4
                    ? "Press send to ask the next question."
                    : "No messages queued. Reset the context."}
                </div>
                <InputGroupAddon align="block-end" className="pt-1">
                  <div className="flex w-28 items-center gap-2">
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {peek}px
                    </span>
                    <Slider
                      aria-label="Previous context peek"
                      value={[peek]}
                      min={64}
                      max={128}
                      step={1}
                      onValueChange={(value) =>
                        setPeek(Array.isArray(value) ? value[0] : value)
                      }
                    />
                  </div>
                  <InputGroupButton
                    type="submit"
                    variant="default"
                    size="icon-sm"
                    disabled={sent === 4}
                    className="ml-auto"
                  >
                    <ArrowUpIcon />
                    <span className="sr-only">Send</span>
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
            </form>
          </CardFooter>
        </Card>
        <div className="px-0.5 text-center text-xs text-muted-foreground">
          Adjust the slider and send. Observe the previous message peak
        </div>
      </div>
    </MessageScrollerProvider>
  )
})

/** autoScroll follows a reply as it grows, while the reader is at the live edge. Scrolling away lets go of it. */
export const Streaming = meta.story(() => {
  const [sent, setSent] = React.useState(0)
  // The answer to the last question streams in, a few characters at a time.
  const [streamed, setStreamed] = React.useState(0)
  React.useEffect(() => {
    setStreamed(0)
    const timer = setInterval(
      () => setStreamed((length) => Math.min(length + 3, 1000)),
      20
    )
    return () => clearInterval(timer)
  }, [sent])

  return (
    <MessageScrollerProvider autoScroll>
      <div className="relative flex flex-col gap-4">
        <Card className="mx-auto h-140 w-full max-w-sm gap-0">
          <CardHeader className="gap-1 border-b">
            <CardTitle>Streaming Messages</CardTitle>
            <CardDescription>
              Auto-scroll follows the live edge of the conversation.
            </CardDescription>
            <CardAction>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label="Reset stream"
                      disabled={sent === 0}
                      onClick={() => setSent(0)}
                    />
                  }
                >
                  <RotateCwIcon />
                </TooltipTrigger>
                <TooltipContent>
                  <p>Reset</p>
                </TooltipContent>
              </Tooltip>
            </CardAction>
          </CardHeader>
          <CardContent className="flex-1 overflow-hidden p-0">
            {sent === 0 ? (
              <Empty className="h-full">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <MessageCircleDashedIcon />
                  </EmptyMedia>
                  <EmptyTitle>Ready to Stream</EmptyTitle>
                  <EmptyDescription>
                    Press send to stream a scripted launch summary.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <MessageScroller>
                <MessageScrollerViewport>
                  <MessageScrollerContent className="p-(--card-spacing)">
                    {sent >= 1 && (
                      <>
                        <MessageScrollerItem
                          messageId="question-1"
                          scrollAnchor
                        >
                          <Message align="end">
                            <MessageContent>
                              <Bubble variant="muted">
                                <BubbleContent>
                                  I&apos;m building a chat for our app and the
                                  scroll behavior is driving me nuts. Every time
                                  the AI streams a reply, the whole thread jumps
                                  around.
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                        <MessageScrollerItem messageId="answer-1">
                          <Message>
                            <MessageContent>
                              <Bubble variant="ghost">
                                <BubbleContent className="whitespace-pre-wrap">
                                  {"That's the classic streaming scroll problem. Wrap your message list in `MessageScroller` and turn on `autoScroll` — the viewport pins to the bottom as tokens arrive, so users always see the latest text land in place.\n\nThe important part: it only auto-scrolls while the reader is already at the bottom. The moment they scroll up to read something earlier, auto-scroll backs off and their position is preserved. You get smooth streaming without fighting the user's intent.".slice(
                                    0,
                                    sent === 1 ? streamed : undefined
                                  )}
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                      </>
                    )}
                    {sent >= 2 && (
                      <>
                        <MessageScrollerItem
                          messageId="question-2"
                          scrollAnchor
                        >
                          <Message align="end">
                            <MessageContent>
                              <Bubble variant="muted">
                                <BubbleContent>
                                  Okay, but when someone sends a new message the
                                  view still feels jarring — like the whole
                                  conversation reloads from the top.
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                        <MessageScrollerItem messageId="answer-2">
                          <Message>
                            <MessageContent>
                              <Bubble variant="ghost">
                                <BubbleContent className="whitespace-pre-wrap">
                                  {"MessageScrollerItem fixes that with turn anchoring. Set `scrollAnchor` on the turn that should settle near the top instead of blindly snapping to the document bottom.\n\nIt also leaves a small peek of the previous exchange visible above the anchor, so context isn't lost. The reply starts in view without that disorienting jump you get from a plain overflow container.".slice(
                                    0,
                                    sent === 2 ? streamed : undefined
                                  )}
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                      </>
                    )}
                    {sent >= 3 && (
                      <>
                        <MessageScrollerItem
                          messageId="question-3"
                          scrollAnchor
                        >
                          <Message align="end">
                            <MessageContent>
                              <Bubble variant="muted">
                                <BubbleContent>
                                  And if they&apos;ve scrolled up to re-read an
                                  older answer? I don&apos;t want to yank them
                                  back down.
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                        <MessageScrollerItem messageId="answer-3">
                          <Message>
                            <MessageContent>
                              <Bubble variant="ghost">
                                <BubbleContent className="whitespace-pre-wrap">
                                  {"You won't. Auto-scroll only runs when the viewport is already pinned to the bottom, so scrolling up is a deliberate opt-out — their place in the thread stays put even as new tokens keep arriving below.\n\nWhen there is content they haven't seen yet, `MessageScrollerButton` appears at the bottom of the viewport. One tap jumps them back to the newest message and re-engages auto-scroll. Same pattern as Slack or iMessage: quiet when you're caught up, helpful when you're not.".slice(
                                    0,
                                    sent === 3 ? streamed : undefined
                                  )}
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                      </>
                    )}
                    {sent >= 4 && (
                      <>
                        <MessageScrollerItem
                          messageId="question-4"
                          scrollAnchor
                        >
                          <Message align="end">
                            <MessageContent>
                              <Bubble variant="muted">
                                <BubbleContent>
                                  Last one — does this work with assistive tech?
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                        <MessageScrollerItem messageId="answer-4">
                          <Message>
                            <MessageContent>
                              <Bubble variant="ghost">
                                <BubbleContent className="whitespace-pre-wrap">
                                  {'`MessageScrollerContent` sets `role="log"` and `aria-relevant="additions"` by default, so screen readers announce new messages as they stream in.\n\nThe scroll button is a real `<button>` with an sr-only label, and it\'s removed from the tab order when you\'re already at the bottom — no ghost focus stops.'.slice(
                                    0,
                                    sent === 4 ? streamed : undefined
                                  )}
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                      </>
                    )}
                  </MessageScrollerContent>
                </MessageScrollerViewport>
                <MessageScrollerButton />
              </MessageScroller>
            )}
          </CardContent>
          <CardFooter className="flex-col gap-2">
            <form
              onSubmit={(event) => {
                event.preventDefault()
                setSent(sent + 1)
              }}
              className="w-full"
            >
              <InputGroup>
                <div className="h-14 w-full px-3 py-2.5 text-muted-foreground">
                  {sent < 4
                    ? "Press send to stream the next answer."
                    : "No messages queued. Reset the stream."}
                </div>
                <InputGroupAddon align="block-end" className="pt-1">
                  <InputGroupButton
                    type="submit"
                    variant="default"
                    size="icon-sm"
                    disabled={sent === 4}
                    className="ml-auto"
                  >
                    <ArrowUpIcon />
                    <span className="sr-only">Send</span>
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
            </form>
          </CardFooter>
        </Card>
        <div className="px-0.5 text-center text-xs text-muted-foreground">
          Streaming is simulated. `autoScroll` is enabled.
        </div>
      </div>
    </MessageScrollerProvider>
  )
})

/** defaultScrollPosition is where a saved thread opens: at its start, its end, or its last anchored turn, with the reply below it. */
export const OpeningPosition = meta.story(() => {
  const [position, setPosition] = React.useState<
    "start" | "end" | "last-anchor"
  >("last-anchor")
  return (
    <div className="relative flex flex-col gap-4">
      <Card className="mx-auto h-140 w-full max-w-sm gap-0">
        <CardHeader className="gap-1 border-b">
          <CardTitle>Opening Position</CardTitle>
          <CardDescription>
            Choose where a saved transcript opens.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex-1 overflow-hidden p-0">
          <MessageScrollerProvider
            key={position}
            defaultScrollPosition={position}
          >
            <MessageScroller>
              <MessageScrollerViewport>
                <MessageScrollerContent className="p-(--card-spacing)">
                  <MessageScrollerItem messageId="open-1" scrollAnchor>
                    <Message align="end">
                      <MessageContent>
                        <Bubble variant="muted">
                          <BubbleContent>
                            This is the first message the user sent in the
                            conversation.
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="open-2">
                    <Message>
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent>
                            Workspace creation rose 8%, but first invite
                            completion only rose 2%.
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="open-3" scrollAnchor>
                    <Message align="end">
                      <MessageContent>
                        <Bubble variant="muted">
                          <BubbleContent>
                            This is the last message the user sent in the
                            conversation.
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="open-4">
                    <Message>
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent className="space-y-2">
                            <p>
                              Start with the invite step. Teams are creating
                              workspaces but waiting to add collaborators.
                            </p>
                            <p>Recommended follow-up:</p>
                            <ol className="list-decimal ps-5">
                              <li>Compare invite drop-off by account size.</li>
                              <li>
                                Check whether users who skip invites still
                                return within 24 hours.
                              </li>
                              <li>
                                Review the empty-state copy on the first project
                                screen.
                              </li>
                              <li>
                                Segment activation by template, since template
                                users may not need invites right away.
                              </li>
                            </ol>
                            <p>
                              If that pattern holds, the next experiment should
                              make collaboration useful earlier instead of
                              prompting for invites harder.
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                </MessageScrollerContent>
              </MessageScrollerViewport>
              <MessageScrollerButton />
            </MessageScroller>
          </MessageScrollerProvider>
        </CardContent>
        <CardFooter className="flex items-center justify-center border-t">
          <Tabs value={position} onValueChange={setPosition} className="w-full">
            <TabsList className="w-full">
              <TabsTrigger value="start">start</TabsTrigger>
              <TabsTrigger value="end">end</TabsTrigger>
              <TabsTrigger value="last-anchor">last-anchor</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardFooter>
      </Card>
      <div className="mx-auto max-w-sm px-0.5 text-center text-xs text-muted-foreground">
        Toggle the defaultScrollPosition to see where the transcript starts when
        you open the thread
      </div>
    </div>
  )
})

/** Earlier messages prepended above keep the reader where they were: the viewport holds on to the row in view by its messageId. */
export const LoadHistory = meta.story(() => {
  const [loaded, setLoaded] = React.useState(false)
  return (
    <MessageScrollerProvider>
      <div className="relative flex flex-col gap-4">
        <Card className="mx-auto h-140 w-full max-w-sm gap-0">
          <CardHeader className="gap-1 border-b">
            <CardTitle>Load History</CardTitle>
            <CardDescription>
              Prepended messages keep your place.
            </CardDescription>
            <CardAction>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label="Reset loaded messages"
                      disabled={!loaded}
                      onClick={() => setLoaded(false)}
                    />
                  }
                >
                  <RotateCwIcon />
                </TooltipTrigger>
                <TooltipContent>
                  <p>Reset</p>
                </TooltipContent>
              </Tooltip>
            </CardAction>
          </CardHeader>
          <CardContent className="flex-1 overflow-hidden p-0">
            <MessageScroller>
              <MessageScrollerViewport>
                <MessageScrollerContent className="p-(--card-spacing)">
                  {loaded && (
                    <>
                      <MessageScrollerItem messageId="history-1">
                        <Message align="end">
                          <MessageContent>
                            <Bubble variant="muted">
                              <BubbleContent>
                                Can you summarize the incident channel?
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                      <MessageScrollerItem messageId="history-2">
                        <Message>
                          <MessageContent>
                            <Bubble variant="ghost">
                              <BubbleContent className="space-y-2">
                                <p>
                                  The first alert was a delayed export job. It
                                  started backing up around 09:42 UTC and
                                  triggered the warning once the retry queue
                                  crossed the threshold.
                                </p>
                                <p>
                                  No customer-facing checkout paths were
                                  affected, but exports for larger workspaces
                                  were running about 12 minutes behind.
                                </p>
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                      <MessageScrollerItem messageId="history-3">
                        <Message align="end">
                          <MessageContent>
                            <Bubble variant="muted">
                              <BubbleContent>
                                Was checkout affected?
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                      <MessageScrollerItem messageId="history-4">
                        <Message>
                          <MessageContent>
                            <Bubble variant="ghost">
                              <BubbleContent className="space-y-2">
                                <p>
                                  No checkout errors were reported. Payment
                                  authorization, order creation, and
                                  confirmation emails stayed inside their normal
                                  latency bands.
                                </p>
                                <p>
                                  The only elevated metric was export queue
                                  depth, which maps to analytics downloads
                                  instead of checkout.
                                </p>
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                      <MessageScrollerItem messageId="history-5">
                        <Message align="end">
                          <MessageContent>
                            <Bubble variant="muted">
                              <BubbleContent>
                                What changed in the last deploy?
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    </>
                  )}
                  <MessageScrollerItem messageId="history-6">
                    <Message>
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent className="space-y-2">
                            <p>
                              Only the export queue worker changed. The deploy
                              moved large CSV jobs onto the shared retry policy,
                              which made each failed attempt hold a worker slot
                              longer than before.
                            </p>
                            <p>
                              The app deploy did not include checkout, pricing,
                              or billing API changes.
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="history-7">
                    <Message align="end">
                      <MessageContent>
                        <Bubble variant="muted">
                          <BubbleContent>
                            Do we need to roll back?
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="history-8">
                    <Message>
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent className="space-y-2">
                            <p>
                              Not yet. Queue depth is recovering after we
                              reduced retry concurrency, and the oldest pending
                              job is now under five minutes old.
                            </p>
                            <p>
                              Keep rollback ready if the queue starts climbing
                              again, but the current trend points toward
                              recovery.
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="history-9">
                    <Message align="end">
                      <MessageContent>
                        <Bubble variant="muted">
                          <BubbleContent>
                            Keep watching for customer-visible issues.
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="history-10">
                    <Message>
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent className="space-y-2">
                            <p>
                              I will watch the queue and support tags for
                              another 15 minutes. I am tracking export failures,
                              delayed download requests, and any support thread
                              that mentions missing reports.
                            </p>
                            <p>
                              If those stay quiet through the next batch window,
                              we can close this as an internal degradation.
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem>
                    <Marker variant="separator">
                      <MarkerContent>End of Conversation</MarkerContent>
                    </Marker>
                  </MessageScrollerItem>
                </MessageScrollerContent>
              </MessageScrollerViewport>
              <MessageScrollerButton />
            </MessageScroller>
          </CardContent>
          <CardFooter className="flex flex-col items-center gap-2 border-t">
            <Button
              type="button"
              disabled={loaded}
              onClick={() => {
                setLoaded(true)
                toast("History loaded", {
                  description: "Scroll up to see earlier messages.",
                })
              }}
              className="w-full"
              variant="secondary"
            >
              {loaded ? "History Loaded" : "Load History"}
            </Button>
            <p className="text-xs text-muted-foreground">
              Restore earlier messages while keeping your place.
            </p>
          </CardFooter>
        </Card>
        <div className="mx-auto max-w-sm px-0.5 text-center text-xs text-balance text-muted-foreground">
          Click Load History to load the entire conversation
        </div>
      </div>
    </MessageScrollerProvider>
  )
})

/** A sent message animates in with transform and opacity only, so its row keeps the size the scroller measures. */
export const MessageScrollerAnimation = meta.story(() => {
  const [animation, setAnimation] = React.useState<MessageAnimationId>("fade")
  const [sent, setSent] = React.useState(0)
  return (
    <div className="relative flex flex-col gap-4">
      <Card className="mx-auto h-140 w-full max-w-sm gap-0">
        <CardHeader className="border-b">
          <CardTitle>Animation</CardTitle>
          <CardDescription>
            Choose how user messages are animated when they are added to the
            conversation.
          </CardDescription>
          <CardAction>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Reset animated messages"
              disabled={sent === 0}
              onClick={() => setSent(0)}
            >
              <RotateCwIcon />
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="min-h-0 flex-1 overflow-hidden p-0">
          {sent === 0 ? (
            <Empty className="h-full">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <MessageCircleDashedIcon />
                </EmptyMedia>
                <EmptyTitle>No Messages Yet</EmptyTitle>
                <EmptyDescription>
                  Click the button below to send the first message.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <MessageScrollerProvider>
              <MessageScroller>
                <MessageScrollerViewport>
                  <MessageScrollerContent className="p-(--card-spacing)">
                    {sent >= 1 && (
                      <>
                        <MessageScrollerItem
                          messageId="animation-1-question"
                          scrollAnchor
                        >
                          <motion.div
                            variants={MESSAGE_ANIMATIONS[animation].variants}
                            initial="initial"
                            animate="animate"
                          >
                            <Message align="end">
                              <MessageContent>
                                <Bubble variant="muted">
                                  <BubbleContent>
                                    Can user messages pop in like iMessage
                                    without breaking anchoring?
                                  </BubbleContent>
                                </Bubble>
                              </MessageContent>
                            </Message>
                          </motion.div>
                        </MessageScrollerItem>
                        <MessageScrollerItem messageId="animation-1-answer">
                          <Message>
                            <MessageContent>
                              <Bubble variant="ghost">
                                <BubbleContent className="space-y-2">
                                  <p>
                                    Yes. Animate the user row with transform and
                                    opacity, and let the assistant response
                                    stream normally below it.
                                  </p>
                                  <p>
                                    That keeps the row measurement predictable
                                    while still giving the newly sent bubble a
                                    more tactile entrance.
                                  </p>
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                      </>
                    )}
                    {sent >= 2 && (
                      <>
                        <MessageScrollerItem
                          messageId="animation-2-question"
                          scrollAnchor
                        >
                          <motion.div
                            variants={MESSAGE_ANIMATIONS[animation].variants}
                            initial="initial"
                            animate="animate"
                          >
                            <Message align="end">
                              <MessageContent>
                                <Bubble variant="muted">
                                  <BubbleContent>
                                    What makes the animation feel more like
                                    iMessage?
                                  </BubbleContent>
                                </Bubble>
                              </MessageContent>
                            </Message>
                          </motion.div>
                        </MessageScrollerItem>
                        <MessageScrollerItem messageId="animation-2-answer">
                          <Message>
                            <MessageContent>
                              <Bubble variant="ghost">
                                <BubbleContent className="space-y-2">
                                  <p>
                                    Use a quick spring from the trailing edge: a
                                    little scale, a small upward move, and no
                                    layout animation.
                                  </p>
                                  <p>
                                    The bubble feels tactile, but the measured
                                    row stays predictable, so anchoring and
                                    auto-scroll do not have to fight a changing
                                    layout.
                                  </p>
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                      </>
                    )}
                    {sent >= 3 && (
                      <>
                        <MessageScrollerItem
                          messageId="animation-3-question"
                          scrollAnchor
                        >
                          <motion.div
                            variants={MESSAGE_ANIMATIONS[animation].variants}
                            initial="initial"
                            animate="animate"
                          >
                            <Message align="end">
                              <MessageContent>
                                <Bubble variant="muted">
                                  <BubbleContent>
                                    Can I switch between presets while testing
                                    the same thread?
                                  </BubbleContent>
                                </Bubble>
                              </MessageContent>
                            </Message>
                          </motion.div>
                        </MessageScrollerItem>
                        <MessageScrollerItem messageId="animation-3-answer">
                          <Message>
                            <MessageContent>
                              <Bubble variant="ghost">
                                <BubbleContent className="space-y-2">
                                  <p>
                                    Yes. Keep the conversation in place while
                                    you change the preset, then send the next
                                    message to compare the new entrance against
                                    the same context.
                                  </p>
                                  <p>
                                    That makes it easier to judge the difference
                                    between a subtle fade, a snappy pop, and a
                                    more dramatic 3D tilt without rebuilding the
                                    scenario each time.
                                  </p>
                                </BubbleContent>
                              </Bubble>
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                      </>
                    )}
                  </MessageScrollerContent>
                </MessageScrollerViewport>
                <MessageScrollerButton />
              </MessageScroller>
            </MessageScrollerProvider>
          )}
        </CardContent>
        <CardFooter className="border-t">
          <Select
            value={animation}
            onValueChange={(value) => setAnimation(value as MessageAnimationId)}
          >
            <SelectTrigger aria-label="Animation preset">
              <SelectValue>{MESSAGE_ANIMATIONS[animation].name}</SelectValue>
            </SelectTrigger>
            <SelectContent align="start" side="top">
              <SelectGroup>
                <SelectItem value="fade">Fade</SelectItem>
                <SelectItem value="slide-up">Slide Up</SelectItem>
                <SelectItem value="slide-side">Slide Side</SelectItem>
                <SelectItem value="pop">Pop</SelectItem>
                <SelectItem value="spring-bounce">Spring Bounce</SelectItem>
                <SelectItem value="blur-fade">Blur Fade</SelectItem>
                <SelectItem value="scale-fade">Scale Fade</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
          <Button
            type="button"
            size="icon"
            className="ml-auto"
            disabled={sent === 3}
            onClick={() => setSent(sent + 1)}
          >
            <ArrowUpIcon />
            <span className="sr-only">Send Message</span>
          </Button>
        </CardFooter>
      </Card>
      <div className="mx-auto max-w-sm px-0.5 text-center text-xs text-balance text-muted-foreground">
        Select an animation then click send to see it in action.
      </div>
    </div>
  )
})

/** useMessageScroller drives the transcript from any component in the provider, here the decorator's: a menu jumps to each question by its messageId. */
export const Commands = meta.story({
  decorators: [
    (Story) => (
      <MessageScrollerProvider defaultScrollPosition="end">
        <Story />
      </MessageScrollerProvider>
    ),
  ],
  render: () => {
    const { scrollToMessage } = useMessageScroller()
    return (
      <div className="relative flex flex-col gap-4">
        <Card className="mx-auto h-140 w-full max-w-sm gap-0">
          <CardHeader className="gap-1 border-b">
            <CardTitle>Commands</CardTitle>
            <CardDescription>
              Drive the transcript from outside.
            </CardDescription>
            <CardAction>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<Button type="button" variant="secondary" />}
                >
                  Jump to...
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" side="bottom" className="w-64">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Conversations</DropdownMenuLabel>
                    <DropdownMenuItem
                      onClick={() =>
                        scrollToMessage("command-activation", {
                          align: "start",
                          behavior: "smooth",
                        })
                      }
                    >
                      <span className="line-clamp-1 min-w-0">
                        We&apos;re seeing activation dip after workspace
                        creation. Can you help me find the likely step?
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() =>
                        scrollToMessage("command-compare", {
                          align: "start",
                          behavior: "smooth",
                        })
                      }
                    >
                      <span className="line-clamp-1 min-w-0">
                        What should I compare before we change the onboarding
                        flow?
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() =>
                        scrollToMessage("command-experiment", {
                          align: "start",
                          behavior: "smooth",
                        })
                      }
                    >
                      <span className="line-clamp-1 min-w-0">
                        Can you turn that into an experiment?
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() =>
                        scrollToMessage("command-risk", {
                          align: "start",
                          behavior: "smooth",
                        })
                      }
                    >
                      <span className="line-clamp-1 min-w-0">
                        What&apos;s the risk if we delay the invite prompt?
                      </span>
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </CardAction>
          </CardHeader>
          <CardContent className="flex-1 overflow-hidden p-0">
            <MessageScroller>
              <MessageScrollerViewport>
                <MessageScrollerContent className="p-(--card-spacing)">
                  <MessageScrollerItem
                    messageId="command-activation"
                    scrollAnchor
                  >
                    <Message align="end">
                      <MessageContent>
                        <Bubble variant="muted">
                          <BubbleContent>
                            We&apos;re seeing activation dip after workspace
                            creation. Can you help me find the likely step?
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="command-activation-answer">
                    <Message>
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent className="space-y-2">
                            <p>
                              The sharpest drop is between creating the
                              workspace and inviting the first teammate.
                            </p>
                            <p>
                              Workspace creation is still healthy, but the
                              invite step is where users pause. That suggests
                              the product is asking for collaboration before the
                              user has enough confidence in the workspace.
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="command-compare" scrollAnchor>
                    <Message align="end">
                      <MessageContent>
                        <Bubble variant="muted">
                          <BubbleContent>
                            What should I compare before we change the
                            onboarding flow?
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="command-compare-answer">
                    <Message>
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent className="space-y-2">
                            <p>Compare three cohorts:</p>
                            <ol className="list-decimal ps-5">
                              <li>
                                Users who choose a template before inviting
                                teammates.
                              </li>
                              <li>Users who start from a blank workspace.</li>
                              <li>
                                Users who skip invites and return within 24
                                hours.
                              </li>
                            </ol>
                            <p>
                              If template users invite faster, the fix is
                              probably better first-run guidance rather than a
                              louder invite prompt.
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem
                    messageId="command-experiment"
                    scrollAnchor
                  >
                    <Message align="end">
                      <MessageContent>
                        <Bubble variant="muted">
                          <BubbleContent>
                            Can you turn that into an experiment?
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="command-experiment-answer">
                    <Message>
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent className="space-y-2">
                            <p>
                              Yes. Create a variant that shows a short checklist
                              after workspace creation:
                            </p>
                            <ul className="list-disc ps-5">
                              <li>Pick a template.</li>
                              <li>Add one project detail.</li>
                              <li>
                                Invite a teammate when the workspace has
                                context.
                              </li>
                            </ul>
                            <p>
                              Measure first invite completion, 24-hour return
                              rate, and whether teams create a second project.
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="command-risk" scrollAnchor>
                    <Message align="end">
                      <MessageContent>
                        <Bubble variant="muted">
                          <BubbleContent>
                            What&apos;s the risk if we delay the invite prompt?
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="command-risk-answer">
                    <Message>
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent className="space-y-2">
                            <p>
                              The main risk is reducing team creation for
                              accounts that already know who they want to
                              invite.
                            </p>
                            <p>
                              To protect that path, keep the invite action
                              visible in the header and only change the primary
                              empty-state guidance. That gives confident teams a
                              direct route without forcing uncertain users
                              through the invite step too early.
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                </MessageScrollerContent>
              </MessageScrollerViewport>
              <MessageScrollerButton />
            </MessageScroller>
          </CardContent>
        </Card>
        <div className="mx-auto max-w-sm px-0.5 text-center text-xs text-balance text-muted-foreground">
          Use the controls to jump to any message in the conversation.
        </div>
      </div>
    )
  },
})

/** useMessageScrollerVisibility tells the current anchored turn, for an outline that marks where the reader is. Its hooks read the provider of the decorator. */
export const Visibility = meta.story({
  decorators: [
    (Story) => (
      <MessageScrollerProvider scrollMargin={12}>
        <Story />
      </MessageScrollerProvider>
    ),
  ],
  render: () => {
    const { scrollToMessage } = useMessageScroller()
    const { currentAnchorId } = useMessageScrollerVisibility()
    return (
      <div className="relative flex flex-col gap-4">
        <div className="relative mx-auto w-full max-w-sm">
          <Card className="h-140 w-full gap-0">
            <CardHeader className="gap-1 border-b">
              <CardTitle>Transcript Outline</CardTitle>
              <CardDescription>
                Track the current anchored turn.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex-1 overflow-hidden p-0">
              <MessageScroller>
                <MessageScrollerViewport>
                  <MessageScrollerContent className="p-(--card-spacing)">
                    <MessageScrollerItem messageId="vis-brief" scrollAnchor>
                      <Message align="end">
                        <MessageContent>
                          <Bubble variant="muted">
                            <BubbleContent>
                              Review the incident handoff and tell me what to
                              read first.
                            </BubbleContent>
                          </Bubble>
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                    <MessageScrollerItem messageId="vis-brief-answer">
                      <Message>
                        <MessageContent>
                          <Bubble variant="ghost">
                            <BubbleContent>
                              Start with the summary and the impact section. The
                              regression affected the upload queue, but the
                              recovery path completed for every queued job.
                            </BubbleContent>
                          </Bubble>
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                    <MessageScrollerItem messageId="vis-impact" scrollAnchor>
                      <Message align="end">
                        <MessageContent>
                          <Bubble variant="muted">
                            <BubbleContent>
                              What was the customer impact?
                            </BubbleContent>
                          </Bubble>
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                    <MessageScrollerItem messageId="vis-impact-answer">
                      <Message>
                        <MessageContent>
                          <Bubble variant="ghost">
                            <BubbleContent className="space-y-2">
                              <p>Impact was limited to delayed processing.</p>
                              <p>
                                No records were dropped, and the reconciliation
                                worker confirmed each retry batch. Support saw
                                confusion from two customers, but there were no
                                checkout or billing errors.
                              </p>
                            </BubbleContent>
                          </Bubble>
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                    <MessageScrollerItem messageId="vis-actions" scrollAnchor>
                      <Message align="end">
                        <MessageContent>
                          <Bubble variant="muted">
                            <BubbleContent>
                              What actions are open?
                            </BubbleContent>
                          </Bubble>
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                    <MessageScrollerItem messageId="vis-actions-answer">
                      <Message>
                        <MessageContent>
                          <Bubble variant="ghost">
                            <BubbleContent className="space-y-2">
                              <p>
                                Keep the retry window enabled until the next
                                deploy, then add a queue-depth alert as the
                                long-term fix.
                              </p>
                              <p>
                                The alert should fire on sustained queue growth,
                                not a single short spike.
                              </p>
                            </BubbleContent>
                          </Bubble>
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                    <MessageScrollerItem messageId="vis-checklist" scrollAnchor>
                      <Message align="end">
                        <MessageContent>
                          <Bubble variant="muted">
                            <BubbleContent>
                              Give me the follow-up checklist.
                            </BubbleContent>
                          </Bubble>
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                    <MessageScrollerItem messageId="vis-checklist-answer">
                      <Message>
                        <MessageContent>
                          <Bubble variant="ghost">
                            <BubbleContent className="space-y-2">
                              <p>
                                After that, compare the queue recovery graph
                                with the deploy timeline so the handoff shows
                                exactly when processing returned to baseline.
                                That makes it easier for support and engineering
                                to answer the same customer questions without
                                re-reading the whole incident thread.
                              </p>
                              <p>
                                I would also add a short owner note beside each
                                follow-up item. The checklist is small, but
                                ownership keeps the retry-window decision, alert
                                tuning, and support macro from drifting into
                                separate follow-up conversations.
                              </p>
                              <p>
                                Keep the retry window enabled until the next
                                deploy, then add a queue-depth alert as the
                                long-term fix.
                              </p>
                              <p>
                                The alert should fire on sustained queue growth,
                                not a single short spike.
                              </p>
                            </BubbleContent>
                          </Bubble>
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                  </MessageScrollerContent>
                </MessageScrollerViewport>
                <MessageScrollerButton />
              </MessageScroller>
            </CardContent>
          </Card>
          <div className="absolute top-1/2 -right-12 -translate-y-1/2">
            <HoverCard>
              <HoverCardTrigger
                render={
                  <button
                    type="button"
                    aria-label="Open transcript outline"
                    className="flex h-9 w-9 flex-col items-center justify-center gap-1 rounded-md transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                }
              >
                <span
                  data-current={currentAnchorId === "vis-brief"}
                  className="h-0.5 w-4 rounded-full bg-muted-foreground/40 data-[current=true]:bg-foreground"
                />
                <span
                  data-current={currentAnchorId === "vis-impact"}
                  className="h-0.5 w-4 rounded-full bg-muted-foreground/40 data-[current=true]:bg-foreground"
                />
                <span
                  data-current={currentAnchorId === "vis-actions"}
                  className="h-0.5 w-4 rounded-full bg-muted-foreground/40 data-[current=true]:bg-foreground"
                />
                <span
                  data-current={currentAnchorId === "vis-checklist"}
                  className="h-0.5 w-4 rounded-full bg-muted-foreground/40 data-[current=true]:bg-foreground"
                />
              </HoverCardTrigger>
              <HoverCardContent
                align="center"
                side="left"
                sideOffset={-28}
                className="flex w-64 flex-col gap-1 rounded-2xl p-1"
              >
                <button
                  type="button"
                  aria-current={
                    currentAnchorId === "vis-brief" ? "location" : undefined
                  }
                  className="flex min-h-7 items-center rounded-xl px-2 py-1.5 text-left text-sm transition-colors outline-none hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground aria-current:bg-accent aria-current:text-accent-foreground"
                  onClick={() =>
                    scrollToMessage("vis-brief", {
                      align: "start",
                      behavior: "smooth",
                    })
                  }
                >
                  <span className="line-clamp-1 min-w-0">
                    Review the incident handoff and tell me what to read first.
                  </span>
                </button>
                <button
                  type="button"
                  aria-current={
                    currentAnchorId === "vis-impact" ? "location" : undefined
                  }
                  className="flex min-h-7 items-center rounded-xl px-2 py-1.5 text-left text-sm transition-colors outline-none hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground aria-current:bg-accent aria-current:text-accent-foreground"
                  onClick={() =>
                    scrollToMessage("vis-impact", {
                      align: "start",
                      behavior: "smooth",
                    })
                  }
                >
                  <span className="line-clamp-1 min-w-0">
                    What was the customer impact?
                  </span>
                </button>
                <button
                  type="button"
                  aria-current={
                    currentAnchorId === "vis-actions" ? "location" : undefined
                  }
                  className="flex min-h-7 items-center rounded-xl px-2 py-1.5 text-left text-sm transition-colors outline-none hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground aria-current:bg-accent aria-current:text-accent-foreground"
                  onClick={() =>
                    scrollToMessage("vis-actions", {
                      align: "start",
                      behavior: "smooth",
                    })
                  }
                >
                  <span className="line-clamp-1 min-w-0">
                    What actions are open?
                  </span>
                </button>
                <button
                  type="button"
                  aria-current={
                    currentAnchorId === "vis-checklist" ? "location" : undefined
                  }
                  className="flex min-h-7 items-center rounded-xl px-2 py-1.5 text-left text-sm transition-colors outline-none hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground aria-current:bg-accent aria-current:text-accent-foreground"
                  onClick={() =>
                    scrollToMessage("vis-checklist", {
                      align: "start",
                      behavior: "smooth",
                    })
                  }
                >
                  <span className="line-clamp-1 min-w-0">
                    Give me the follow-up checklist.
                  </span>
                </button>
              </HoverCardContent>
            </HoverCard>
          </div>
        </div>
        <div className="mx-auto max-w-sm px-0.5 text-center text-xs text-muted-foreground">
          Open the outline to jump between anchored turns as you read.
        </div>
      </div>
    )
  },
})

/** useMessageScrollerScrollable tells toward which edges the viewport can still scroll. Its hook reads the provider of the decorator. */
export const Scrollable = meta.story({
  decorators: [
    (Story) => (
      <MessageScrollerProvider defaultScrollPosition="start">
        <Story />
      </MessageScrollerProvider>
    ),
  ],
  render: () => {
    const { start, end } = useMessageScrollerScrollable()
    return (
      <div className="mx-auto flex w-full max-w-sm flex-col gap-4">
        <Card className="h-140 w-full gap-0 overflow-hidden">
          <CardHeader className="gap-1 border-b">
            <CardTitle>Scroll Status</CardTitle>
            <CardDescription>
              Where the reader can go scroll to based on current scroll
              position.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex-1 overflow-hidden p-0">
            <MessageScroller>
              <MessageScrollerViewport>
                <MessageScrollerContent className="gap-4 p-(--card-spacing)">
                  <MessageScrollerItem messageId="scrollable-1" scrollAnchor>
                    <Message align="end">
                      <MessageContent>
                        <Bubble variant="muted">
                          <BubbleContent>
                            Review scroll checkpoint 1.
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="scrollable-2">
                    <Message>
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent className="space-y-2">
                            <p>
                              Checkpoint 2 is synced. The scrollable hook
                              updates as the viewport moves.
                            </p>
                            <p>
                              When the reader is at the first message, the
                              footer should only point them down. Once they move
                              into the middle of the transcript, it should
                              explain that both directions are available.
                            </p>
                            <p>
                              At the latest message, the footer should switch
                              again and only point them back up.
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="scrollable-3" scrollAnchor>
                    <Message align="end">
                      <MessageContent>
                        <Bubble variant="muted">
                          <BubbleContent>
                            Review scroll checkpoint 3.
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="scrollable-4">
                    <Message>
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent className="space-y-2">
                            <p>
                              Checkpoint 4 is synced. The scrollable hook
                              updates as the viewport moves.
                            </p>
                            <p>
                              When the reader is at the first message, the
                              footer should only point them down. Once they move
                              into the middle of the transcript, it should
                              explain that both directions are available.
                            </p>
                            <p>
                              At the latest message, the footer should switch
                              again and only point them back up.
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="scrollable-5" scrollAnchor>
                    <Message align="end">
                      <MessageContent>
                        <Bubble variant="muted">
                          <BubbleContent>
                            Review scroll checkpoint 5.
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="scrollable-6">
                    <Message>
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent className="space-y-2">
                            <p>
                              Checkpoint 6 is synced. The scrollable hook
                              updates as the viewport moves.
                            </p>
                            <p>
                              When the reader is at the first message, the
                              footer should only point them down. Once they move
                              into the middle of the transcript, it should
                              explain that both directions are available.
                            </p>
                            <p>
                              At the latest message, the footer should switch
                              again and only point them back up.
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="scrollable-7" scrollAnchor>
                    <Message align="end">
                      <MessageContent>
                        <Bubble variant="muted">
                          <BubbleContent>
                            Review scroll checkpoint 7.
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="scrollable-8">
                    <Message>
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent className="space-y-2">
                            <p>
                              Checkpoint 8 is synced. The scrollable hook
                              updates as the viewport moves.
                            </p>
                            <p>
                              When the reader is at the first message, the
                              footer should only point them down. Once they move
                              into the middle of the transcript, it should
                              explain that both directions are available.
                            </p>
                            <p>
                              At the latest message, the footer should switch
                              again and only point them back up.
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                </MessageScrollerContent>
              </MessageScrollerViewport>
              <MessageScrollerButton />
            </MessageScroller>
          </CardContent>
          <CardFooter className="justify-center border-t text-center text-sm text-muted-foreground">
            {start && end
              ? "You can scroll both ways."
              : end
                ? "You are at the top. You can only scroll down."
                : start
                  ? "You are at the bottom. You can only scroll up."
                  : "All messages fit in the viewport."}
          </CardFooter>
        </Card>
        <div className="px-0.5 text-center text-xs text-muted-foreground">
          Scroll the transcript to see the footer update.
        </div>
      </div>
    )
  },
})

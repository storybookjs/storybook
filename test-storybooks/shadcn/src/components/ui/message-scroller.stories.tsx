import { MessageAnimated } from "@/components/message-animated"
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
import { createChat, getMessageText } from "@/lib/ai"
import {
  MESSAGE_ANIMATIONS,
  type MessageAnimationId,
} from "@/lib/message-animations"
import { useChat } from "@ai-sdk/react"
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
import * as React from "react"
import { toast } from "sonner"

import preview from "#.storybook/preview"

/** A chat scroll container that anchors turns, opens saved transcripts, follows streamed responses, loads history without jumping, and jumps to any message. */
const meta = preview.meta({
  title: "Components/Message Scroller",
  component: MessageScroller,
})

export const Demo = meta.story(() => {
  const chat = createChat()
    .user(
      "I'm building a chat for our app and the scroll behavior is driving me nuts. Every time the AI streams a reply, the whole thread jumps around."
    )
    .sleep(1000)
    .assistant(
      "That's the classic streaming scroll problem. Wrap your message list in `MessageScroller` and turn on `autoScroll` — the viewport pins to the bottom as tokens arrive, so users always see the latest text land in place.\n\nThe important part: it only auto-scrolls while the reader is already at the bottom. The moment they scroll up to read something earlier, auto-scroll backs off and their position is preserved. You get smooth streaming without fighting the user's intent."
    )
    .user(
      "Okay, but when someone sends a new message the view still feels jarring — like the whole conversation reloads from the top."
    )
    .sleep(1000)
    .assistant(
      "MessageScrollerItem fixes that with turn anchoring. Set `scrollAnchor` on the turn that should settle near the top instead of blindly snapping to the document bottom.\n\nIt also leaves a small peek of the previous exchange visible above the anchor, so context isn't lost. The reply starts in view without that disorienting jump you get from a plain overflow container."
    )
    .user(
      "And if they've scrolled up to re-read an older answer? I don't want to yank them back down."
    )
    .sleep(1000)
    .assistant(
      "You won't. Auto-scroll only runs when the viewport is already pinned to the bottom, so scrolling up is a deliberate opt-out — their place in the thread stays put even as new tokens keep arriving below.\n\nWhen there is content they haven't seen yet, `MessageScrollerButton` appears at the bottom of the viewport. One tap jumps them back to the newest message and re-engages auto-scroll. Same pattern as Slack or iMessage: quiet when you're caught up, helpful when you're not."
    )
    .user("Last one — does this work with assistive tech?")
    .sleep(1000)
    .assistant(
      '`MessageScrollerContent` sets `role="log"` and `aria-relevant="additions"` by default, so screen readers announce new messages as they stream in.\n\nThe scroll button is a real `<button>` with an sr-only label, and it\'s removed from the tab order when you\'re already at the bottom — no ghost focus stops.'
    )

  const initialMessages = chat.get(0)

  const transport = chat.transport({ delayMs: 20 })

  const { messages, sendMessage, status, setMessages } = useChat({
    messages: initialMessages,
    transport,
  })
  const nextMessage = chat.next(messages)
  const isBusy = status === "submitted" || status === "streaming"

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
                      onClick={() => setMessages(initialMessages)}
                      disabled={isBusy}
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
            {messages.length === 0 ? (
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
                  <MessageScrollerContent
                    aria-busy={isBusy}
                    className="p-(--card-spacing)"
                  >
                    {messages.map((message) => (
                      <MessageAnimated
                        key={message.id}
                        message={message}
                        scrollAnchor={message.role === "user"}
                      />
                    ))}
                  </MessageScrollerContent>
                </MessageScrollerViewport>
                <MessageScrollerButton />
              </MessageScroller>
            )}
          </CardContent>
          <CardFooter className="flex-col gap-2">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (!nextMessage || isBusy) {
                  return
                }
                void sendMessage(nextMessage)
              }}
              className="w-full"
            >
              <InputGroup>
                <div className="h-14 w-full px-3 py-2.5">
                  <span
                    className="line-clamp-2 opacity-60 data-[status=ready]:opacity-100"
                    data-status={status}
                  >
                    {nextMessage ? (
                      getMessageText(nextMessage)
                    ) : (
                      <span className="text-muted-foreground">
                        No messages queued. Reset the conversation.
                      </span>
                    )}
                  </span>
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
                    disabled={!nextMessage || isBusy}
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

/**
 * A turn is the part of the conversation that starts a new exchange. In a simple
 * AI chat, that is usually the user's message and the assistant reply that follows.
 *
 * An anchor is the row the viewport should treat as the start of that turn. Mark
 * that row with `scrollAnchor`. When a new anchor is appended, the viewport moves
 * it near the top and keeps a peek of the previous item above it, so the new turn
 * does not feel detached from its context.
 *
 * ```tsx
 * // This tells the scroller to anchor the user's message for the next turn.
 * <MessageScrollerItem
 *   messageId={message.id}
 *   scrollAnchor={message.role === "user"}
 * />
 * ```
 *
 * Scroll anchors are not tied to message role. You can turn any row into an anchor:
 * a user message, a system marker, a handoff event, or anything else that starts a
 * meaningful turn. `MessageScroller` only needs to know which row should anchor the
 * viewport.
 *
 * In the following example, the user's message is anchored. When you send a new message, the viewport anchors it near the top and appends the assistant reply below it. Toggle the anchor to the assistant's message to see the difference.
 */
export const Anchoring = meta.story(() => {
  const [anchorRole, setAnchorRole] = React.useState<"user" | "assistant">(
    "user"
  )
  const [messages, setMessages] = React.useState<
    { id: string; role: "user" | "assistant"; text: string }[]
  >([])
  const [messageIndex, setMessageIndex] = React.useState(0)
  const nextMessage = (
    [
      {
        id: "anchor-1-user",
        role: "user",
        text: "Can you show me how anchoring behaves when a new prompt starts the turn?",
      },
      {
        id: "anchor-1-assistant",
        role: "assistant",
        text: "Append the user prompt first, then append the assistant response. With User selected, the prompt settles near the top and the assistant response fills in below it.",
      },
      {
        id: "anchor-2-user",
        role: "user",
        text: "What changes when assistant messages are the anchor?",
      },
      {
        id: "anchor-2-assistant",
        role: "assistant",
        text: "Now each assistant response is the item `MessageScroller` keeps in view. This is useful when the reply is the moment you want readers to land on after each turn.",
      },
      {
        id: "anchor-3-user",
        role: "user",
        text: "Can I switch roles and keep adding turns?",
      },
      {
        id: "anchor-3-assistant",
        role: "assistant",
        text: "Yes. The next appended message with the selected role becomes the anchor, so you can compare user and assistant anchoring without resetting the demo.",
      },
    ] satisfies Array<{ id: string; role: "user" | "assistant"; text: string }>
  )[messageIndex]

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
              disabled={messages.length === 0}
              onClick={() => {
                setMessages([])
                setMessageIndex(0)
              }}
            >
              <RotateCwIcon />
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="min-h-0 flex-1 overflow-hidden p-0">
          {messages.length === 0 ? (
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
                    {messages.map((message) => (
                      <MessageAnimated
                        key={message.id}
                        message={message}
                        scrollAnchor={message.role === anchorRole}
                        userVariant="muted"
                        assistantVariant="ghost"
                      />
                    ))}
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
              const nextValue = value[0]

              if (nextValue === "user" || nextValue === "assistant") {
                setAnchorRole(nextValue)
                setMessages([])
                setMessageIndex(0)
              }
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
            disabled={!nextMessage}
            onClick={() => {
              if (!nextMessage) {
                return
              }

              setMessages((messages) => [...messages, nextMessage])
              setMessageIndex((index) => index + 1)
            }}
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

/**
 * In a group chat, the turn boundary is more specific than "the user message". It is often
 * the message that asks the model to respond, or a marker like "Marcus joined the
 * chat". Typing indicators and history controls usually should not anchor.
 *
 * Because anchoring is role-independent, you can anchor a marker just as easily as
 * a message.
 *
 * ```tsx
 * <MessageScrollerItem messageId="marcus-joined" scrollAnchor>
 *   <Marker variant="separator">
 *     <MarkerContent>Marcus joined the chat</MarkerContent>
 *   </Marker>
 * </MessageScrollerItem>
 * ```
 */
export const GroupChat = meta.story(() => {
  const [demoKey, setDemoKey] = React.useState(0)
  const [rockyTurn, setRockyTurn] = React.useState<
    "idle" | "marker" | "message"
  >("idle")
  const buttonLabel =
    rockyTurn === "idle" ? "Add Rocky" : "Send Message as Rocky"
  const isComplete = rockyTurn === "message"

  return (
    <MessageScrollerProvider>
      <div className="relative flex flex-col gap-4">
        <Card className="mx-auto h-140 w-full max-w-sm gap-0">
          <CardHeader className="gap-1 border-b">
            <CardTitle>Group Chat</CardTitle>
            <CardDescription>
              A group chat with several participants and an assistant. The
              Marker is marked as a turn.
            </CardDescription>
            <CardAction>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label="Reset conversation"
                      disabled={rockyTurn === "idle"}
                      onClick={() => {
                        setRockyTurn("idle")
                        setDemoKey((key) => key + 1)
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
          <CardContent className="min-h-0 flex-1 p-0">
            <MessageScrollerProvider>
              <MessageScroller key={demoKey}>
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
                      <Message align="start">
                        <MessageContent>
                          <MessageHeader>Mary (Agent)</MessageHeader>
                          <Bubble variant="ghost">
                            <BubbleContent>
                              Yes. Confirmed. The curve points to a
                              microorganism harvesting stellar energy and
                              breeding near carbon dioxide. If @rocky agrees,
                              this is the clue we need.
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
                    {rockyTurn !== "idle" && (
                      <MessageScrollerItem scrollAnchor>
                        <Marker variant="separator">
                          <MarkerContent>
                            Rocky has joined the chat
                          </MarkerContent>
                        </Marker>
                      </MessageScrollerItem>
                    )}
                    {rockyTurn === "message" && (
                      <MessageScrollerItem messageId="group-5">
                        <Message align="start">
                          <MessageContent>
                            <MessageHeader>Rocky</MessageHeader>
                            <Bubble variant="tinted">
                              <BubbleContent>
                                Amaze. Astrophage eats light, makes heat, goes
                                to carbon dioxide. Rocky has fuel model. Grace
                                is smart.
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
              disabled={isComplete}
              onClick={() =>
                setRockyTurn((turn) => (turn === "idle" ? "marker" : "message"))
              }
              className="w-full"
              variant="secondary"
            >
              {buttonLabel}
            </Button>
            <p className="text-xs text-muted-foreground">
              {rockyTurn === "idle"
                ? "This will create a marker and make it the anchor"
                : "Now send Rocky's reply into the conversation"}
            </p>
          </CardFooter>
        </Card>
        <div className="mx-auto max-w-sm px-0.5 text-center text-xs text-balance text-muted-foreground">
          When a user joins, a marker is created. scrollAnchor on the marker
          marks it as the next turn
        </div>
      </div>
    </MessageScrollerProvider>
  )
})

/**
 * When a new turn starts, it should still feel like part of the same continuous
 * thread. `scrollPreviousItemPeek` keeps a slice of the previous item visible
 * above the anchor, so the reader keeps their context instead of feeling like the
 * conversation restarted on a blank page.
 *
 * ```tsx
 * // Keep 64px of the previous turn visible above the newly anchored row.
 * <MessageScrollerProvider scrollPreviousItemPeek={64}>
 *   <MessageScroller>{/* anchored turns *​/}</MessageScroller>
 * </MessageScrollerProvider>
 * ```
 *
 * Adjust the peek amount in the example below to see how it affects the conversation.
 */
export const PreviousContext = meta.story(() => {
  const chat = createChat()
    .user(
      "I'm building a chat for our app and the scroll behavior is driving me nuts. Every time the AI streams a reply, the whole thread jumps around."
    )
    .sleep(1000)
    .assistant(
      "That's the classic streaming scroll problem. Wrap your message list in `MessageScroller` and turn on `autoScroll` — the viewport pins to the bottom as tokens arrive, so users always see the latest text land in place.\n\nThe important part: it only auto-scrolls while the reader is already at the bottom. The moment they scroll up to read something earlier, auto-scroll backs off and their position is preserved. You get smooth streaming without fighting the user's intent."
    )
    .user(
      "Okay, but when someone sends a new message the view still feels jarring — like the whole conversation reloads from the top."
    )
    .sleep(1000)
    .assistant(
      "MessageScrollerItem fixes that with turn anchoring. Set `scrollAnchor` on the turn that should settle near the top instead of blindly snapping to the document bottom.\n\nIt also leaves a small peek of the previous exchange visible above the anchor, so context isn't lost. The reply starts in view without that disorienting jump you get from a plain overflow container."
    )
    .user(
      "And if they've scrolled up to re-read an older answer? I don't want to yank them back down."
    )
    .sleep(1000)
    .assistant(
      "You won't. Auto-scroll only runs when the viewport is already pinned to the bottom, so scrolling up is a deliberate opt-out — their place in the thread stays put even as new tokens keep arriving below.\n\nWhen there is content they haven't seen yet, `MessageScrollerButton` appears at the bottom of the viewport. One tap jumps them back to the newest message and re-engages auto-scroll. Same pattern as Slack or iMessage: quiet when you're caught up, helpful when you're not."
    )
    .user("Last one — does this work with assistive tech?")
    .sleep(1000)
    .assistant(
      '`MessageScrollerContent` sets `role="log"` and `aria-relevant="additions"` by default, so screen readers announce new messages as they stream in.\n\nThe scroll button is a real `<button>` with an sr-only label, and it\'s removed from the tab order when you\'re already at the bottom — no ghost focus stops.'
    )

  const initialMessages = chat.get(2)

  const transport = chat.transport({
    delayMs: 35,
  })

  const [demoKey, setDemoKey] = React.useState(0)
  const [peek, setPeek] = React.useState(64)
  const { messages, sendMessage, setMessages, status } = useChat({
    messages: initialMessages,
    transport,
  })
  const nextMessage = chat.next(messages)
  const isBusy = status === "submitted" || status === "streaming"

  return (
    <MessageScrollerProvider
      key={demoKey}
      scrollMargin={24}
      scrollPreviousItemPeek={peek}
    >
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
                      disabled={isBusy}
                      onClick={() => {
                        setMessages(initialMessages)
                        setPeek(64)
                        setDemoKey((key) => key + 1)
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
                <MessageScrollerContent
                  aria-busy={isBusy}
                  className="p-(--card-spacing)"
                >
                  {messages.map((message) => (
                    <MessageAnimated
                      key={message.id}
                      message={message}
                      scrollAnchor={message.role === "user"}
                    />
                  ))}
                </MessageScrollerContent>
              </MessageScrollerViewport>
              <MessageScrollerButton />
            </MessageScroller>
          </CardContent>
          <CardFooter className="flex-col gap-2">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (!nextMessage || isBusy) {
                  return
                }
                void sendMessage(nextMessage)
              }}
              className="w-full"
            >
              <InputGroup>
                <div className="h-14 w-full px-3 py-2.5">
                  <span
                    className="line-clamp-2 opacity-60 data-[status=ready]:opacity-100"
                    data-status={status}
                  >
                    {nextMessage ? (
                      getMessageText(nextMessage)
                    ) : (
                      <span className="text-muted-foreground">
                        No messages queued. Reset the context.
                      </span>
                    )}
                  </span>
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
                      disabled={isBusy}
                      onValueChange={(value) => {
                        const nextValue = Array.isArray(value)
                          ? value[0]
                          : value

                        setPeek(nextValue ?? 64)
                      }}
                    />
                  </div>
                  <InputGroupButton
                    type="submit"
                    variant="default"
                    size="icon-sm"
                    disabled={!nextMessage || isBusy}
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

/**
 * When the reader is at the live edge, either because they stayed there or
 * returned there, `autoScroll` keeps streamed replies in view as they grow.
 * Scrolling away from the live edge releases the view, whether by wheel, touch,
 * keyboard scroll keys, or dragging the scrollbar. An explicit message jump
 * releases it too. New chunks can then arrive without moving the reader.
 *
 * `autoScroll` composes with turn anchoring. When a new turn anchors near the
 * top, the view stays put while the reply streams into the room below it. Once
 * the reply fills the viewport, the reader is back at the live edge and
 * follow-output takes over from the anchor.
 *
 * ```tsx
 * <MessageScrollerProvider autoScroll>
 *   <MessageScroller>{/* streamed turns *​/}</MessageScroller>
 * </MessageScrollerProvider>
 * ```
 *
 * Calling `scrollToEnd`, or pressing `MessageScrollerButton`, re-engages
 * follow-output when `autoScroll` is enabled, so a reader who scrolled away can
 * return to the live edge and keep following. The root and viewport expose
 * `data-autoscrolling` while that programmatic scroll to the latest message runs,
 * so you can conditionally apply styles during the transition.
 */
export const Streaming = meta.story(() => {
  const chat = createChat()
    .user(
      "I'm building a chat for our app and the scroll behavior is driving me nuts. Every time the AI streams a reply, the whole thread jumps around."
    )
    .sleep(1000)
    .assistant(
      "That's the classic streaming scroll problem. Wrap your message list in `MessageScroller` and turn on `autoScroll` — the viewport pins to the bottom as tokens arrive, so users always see the latest text land in place.\n\nThe important part: it only auto-scrolls while the reader is already at the bottom. The moment they scroll up to read something earlier, auto-scroll backs off and their position is preserved. You get smooth streaming without fighting the user's intent."
    )
    .user(
      "Okay, but when someone sends a new message the view still feels jarring — like the whole conversation reloads from the top."
    )
    .sleep(1000)
    .assistant(
      "MessageScrollerItem fixes that with turn anchoring. Set `scrollAnchor` on the turn that should settle near the top instead of blindly snapping to the document bottom.\n\nIt also leaves a small peek of the previous exchange visible above the anchor, so context isn't lost. The reply starts in view without that disorienting jump you get from a plain overflow container."
    )
    .user(
      "And if they've scrolled up to re-read an older answer? I don't want to yank them back down."
    )
    .sleep(1000)
    .assistant(
      "You won't. Auto-scroll only runs when the viewport is already pinned to the bottom, so scrolling up is a deliberate opt-out — their place in the thread stays put even as new tokens keep arriving below.\n\nWhen there is content they haven't seen yet, `MessageScrollerButton` appears at the bottom of the viewport. One tap jumps them back to the newest message and re-engages auto-scroll. Same pattern as Slack or iMessage: quiet when you're caught up, helpful when you're not."
    )
    .user("Last one — does this work with assistive tech?")
    .sleep(1000)
    .assistant(
      '`MessageScrollerContent` sets `role="log"` and `aria-relevant="additions"` by default, so screen readers announce new messages as they stream in.\n\nThe scroll button is a real `<button>` with an sr-only label, and it\'s removed from the tab order when you\'re already at the bottom — no ghost focus stops.'
    )

  const initialMessages = chat.get(0)

  const transport = chat.transport({ delayMs: 20 })

  const { messages, sendMessage, setMessages, status } = useChat({
    messages: initialMessages,
    transport,
  })
  const nextMessage = chat.next(messages)
  const isBusy = status === "submitted" || status === "streaming"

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
                      onClick={() => setMessages(initialMessages)}
                      disabled={messages.length === 0 || isBusy}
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
            {messages.length === 0 ? (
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
                  <MessageScrollerContent
                    aria-busy={isBusy}
                    className="p-(--card-spacing)"
                  >
                    {messages.map((message) => (
                      <MessageAnimated
                        key={message.id}
                        message={message}
                        scrollAnchor={message.role === "user"}
                      />
                    ))}
                  </MessageScrollerContent>
                </MessageScrollerViewport>
                <MessageScrollerButton />
              </MessageScroller>
            )}
          </CardContent>
          <CardFooter className="flex-col gap-2">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (!nextMessage || isBusy) {
                  return
                }
                void sendMessage(nextMessage)
              }}
              className="w-full"
            >
              <InputGroup>
                <div className="h-14 w-full px-3 py-2.5">
                  <span
                    className="line-clamp-2 opacity-60 data-[status=ready]:opacity-100"
                    data-status={status}
                  >
                    {nextMessage ? (
                      getMessageText(nextMessage)
                    ) : (
                      <span className="text-muted-foreground">
                        No messages queued. Reset the stream.
                      </span>
                    )}
                  </span>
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
                    disabled={!nextMessage || isBusy}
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

/**
 * It can seem reasonable to reopen a saved thread at the absolute end of the
 * transcript, but that often drops the reader into the conversation without enough
 * context. A better default is `"last-anchor"`: show the last meaningful turn,
 * like the user's latest message, with the reply below it.
 *
 * That gives the reader an immediate place in the thread. They can see what they
 * asked, where the answer starts, and continue from there without reconstructing
 * the conversation from the bottom edge.
 *
 * ```tsx
 * <MessageScrollerProvider defaultScrollPosition="last-anchor">
 *   <MessageScroller>{/* transcript *​/}</MessageScroller>
 * </MessageScrollerProvider>
 * ```
 *
 * `"last-anchor"` is keyed on `scrollAnchor`, not message role. If no anchor
 * exists, or the last anchored turn already fits in the viewport, it falls back to
 * `"end"`.
 *
 * Use `"start"` when you want to resume at the beginning of a conversation, or
 * `"end"` when the absolute latest message is the right place to land.
 */
export const OpeningPosition = meta.story({
  decorators: [
    (Story) => (
      <MessageScrollerProvider>
        <Story />
      </MessageScrollerProvider>
    ),
  ],
  render: () => {
    const [positionKey, setPositionKey] = React.useState(0)
    const [position, setPosition] = React.useState<
      "start" | "end" | "last-anchor"
    >("last-anchor")

    const { scrollToEnd, scrollToMessage, scrollToStart } = useMessageScroller()

    React.useLayoutEffect(() => {
      const frame = requestAnimationFrame(() => {
        if (position === "start") {
          scrollToStart({ behavior: "auto" })
          return
        }

        if (position === "end") {
          scrollToEnd({ behavior: "auto" })
          return
        }

        scrollToMessage("open-3", {
          align: "start",
          behavior: "auto",
          scrollMargin: 64,
        })
      })

      return () => {
        cancelAnimationFrame(frame)
      }
    }, [position, positionKey, scrollToEnd, scrollToMessage, scrollToStart])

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
            <MessageScroller>
              <MessageScrollerViewport>
                <MessageScrollerContent className="p-(--card-spacing)">
                  <MessageScrollerItem messageId="open-1" scrollAnchor>
                    <Message align="end">
                      <MessageContent>
                        <Bubble variant="muted">
                          <BubbleContent className="space-y-2">
                            <p className="whitespace-pre-wrap">
                              This is the first message the user sent in the
                              conversation.
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="open-2" scrollAnchor={false}>
                    <Message align="start">
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent className="space-y-2">
                            <p className="whitespace-pre-wrap">
                              Workspace creation rose 8%, but first invite
                              completion only rose 2%.
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="open-3" scrollAnchor>
                    <Message align="end">
                      <MessageContent>
                        <Bubble variant="muted">
                          <BubbleContent className="space-y-2">
                            <p className="whitespace-pre-wrap">
                              This is the last message the user sent in the
                              conversation.
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="open-4" scrollAnchor={false}>
                    <Message align="start">
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent className="space-y-2">
                            <p className="whitespace-pre-wrap">
                              Start with the invite step. Teams are creating
                              workspaces but waiting to add collaborators.
                            </p>
                            <p className="whitespace-pre-wrap">
                              Recommended follow-up:
                            </p>
                            <p className="whitespace-pre-wrap">
                              {
                                "1. Compare invite drop-off by account size.\n2. Check whether users who skip invites still return within 24 hours.\n3. Review the empty-state copy on the first project screen.\n4. Segment activation by template, since template users may not need invites right away."
                              }
                            </p>
                            <p className="whitespace-pre-wrap">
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
          </CardContent>
          <CardFooter className="flex items-center justify-center border-t">
            <Tabs
              value={position}
              onValueChange={(value) => {
                if (
                  value === "start" ||
                  value === "end" ||
                  value === "last-anchor"
                ) {
                  setPosition(value)
                  setPositionKey((key) => key + 1)
                }
              }}
              className="w-full"
            >
              <TabsList className="w-full">
                <TabsTrigger value="start">start</TabsTrigger>
                <TabsTrigger value="end">end</TabsTrigger>
                <TabsTrigger value="last-anchor">last-anchor</TabsTrigger>
              </TabsList>
            </Tabs>
          </CardFooter>
        </Card>
        <div className="mx-auto max-w-sm px-0.5 text-center text-xs text-muted-foreground">
          Toggle the defaultScrollPosition to see where the transcript starts
          when you open the thread
        </div>
      </div>
    )
  },
})

/**
 * Loading earlier messages should not move the conversation the reader is already
 * looking at. When older rows are prepended above the current transcript,
 * `MessageScrollerViewport` preserves the visible row so the reader stays in the
 * same place while history loads above them.
 *
 * This is enabled by default through `preserveScrollOnPrepend`.
 *
 * Use stable `messageId` values for message rows. That gives the scroller a
 * specific row to preserve instead of guessing from whichever pixel happens to sit
 * at the viewport edge.
 */
export const LoadHistory = meta.story(() => {
  const [demoKey, setDemoKey] = React.useState(0)
  const [visibleCount, setVisibleCount] = React.useState(5)
  const canLoadHistory = visibleCount < 10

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
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label="Reset loaded messages"
                      disabled={visibleCount === 5}
                      onClick={() => {
                        setVisibleCount(5)
                        setDemoKey((key) => key + 1)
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
            <MessageScroller key={demoKey}>
              <MessageScrollerViewport>
                <MessageScrollerContent className="p-(--card-spacing)">
                  {visibleCount === 10 && (
                    <>
                      <MessageScrollerItem messageId="msg-1">
                        <Message align="end">
                          <MessageContent>
                            <Bubble variant="muted">
                              <BubbleContent className="space-y-2">
                                <p className="whitespace-pre-wrap">
                                  Can you summarize the incident channel?
                                </p>
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                      <MessageScrollerItem messageId="msg-2">
                        <Message align="start">
                          <MessageContent>
                            <Bubble variant="ghost">
                              <BubbleContent className="space-y-2">
                                <p className="whitespace-pre-wrap">
                                  The first alert was a delayed export job. It
                                  started backing up around 09:42 UTC and
                                  triggered the warning once the retry queue
                                  crossed the threshold.
                                </p>
                                <p className="whitespace-pre-wrap">
                                  No customer-facing checkout paths were
                                  affected, but exports for larger workspaces
                                  were running about 12 minutes behind.
                                </p>
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                      <MessageScrollerItem messageId="msg-3">
                        <Message align="end">
                          <MessageContent>
                            <Bubble variant="muted">
                              <BubbleContent className="space-y-2">
                                <p className="whitespace-pre-wrap">
                                  Was checkout affected?
                                </p>
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                      <MessageScrollerItem messageId="msg-4">
                        <Message align="start">
                          <MessageContent>
                            <Bubble variant="ghost">
                              <BubbleContent className="space-y-2">
                                <p className="whitespace-pre-wrap">
                                  No checkout errors were reported. Payment
                                  authorization, order creation, and
                                  confirmation emails stayed inside their normal
                                  latency bands.
                                </p>
                                <p className="whitespace-pre-wrap">
                                  The only elevated metric was export queue
                                  depth, which maps to analytics downloads
                                  instead of checkout.
                                </p>
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                      <MessageScrollerItem messageId="msg-5">
                        <Message align="end">
                          <MessageContent>
                            <Bubble variant="muted">
                              <BubbleContent className="space-y-2">
                                <p className="whitespace-pre-wrap">
                                  What changed in the last deploy?
                                </p>
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    </>
                  )}
                  <MessageScrollerItem messageId="msg-6">
                    <Message align="start">
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent className="space-y-2">
                            <p className="whitespace-pre-wrap">
                              Only the export queue worker changed. The deploy
                              moved large CSV jobs onto the shared retry policy,
                              which made each failed attempt hold a worker slot
                              longer than before.
                            </p>
                            <p className="whitespace-pre-wrap">
                              The app deploy did not include checkout, pricing,
                              or billing API changes.
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="msg-7">
                    <Message align="end">
                      <MessageContent>
                        <Bubble variant="muted">
                          <BubbleContent className="space-y-2">
                            <p className="whitespace-pre-wrap">
                              Do we need to roll back?
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="msg-8">
                    <Message align="start">
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent className="space-y-2">
                            <p className="whitespace-pre-wrap">
                              Not yet. Queue depth is recovering after we
                              reduced retry concurrency, and the oldest pending
                              job is now under five minutes old.
                            </p>
                            <p className="whitespace-pre-wrap">
                              Keep rollback ready if the queue starts climbing
                              again, but the current trend points toward
                              recovery.
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="msg-9">
                    <Message align="end">
                      <MessageContent>
                        <Bubble variant="muted">
                          <BubbleContent className="space-y-2">
                            <p className="whitespace-pre-wrap">
                              Keep watching for customer-visible issues.
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="msg-10">
                    <Message align="start">
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent className="space-y-2">
                            <p className="whitespace-pre-wrap">
                              I will watch the queue and support tags for
                              another 15 minutes. I am tracking export failures,
                              delayed download requests, and any support thread
                              that mentions missing reports.
                            </p>
                            <p className="whitespace-pre-wrap">
                              If those stay quiet through the next batch window,
                              we can close this as an internal degradation.
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem scrollAnchor={false}>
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
              disabled={!canLoadHistory}
              onClick={() => {
                setVisibleCount(10)
                toast("History loaded", {
                  description: "Scroll up to see earlier messages.",
                })
              }}
              className="w-full"
              variant="secondary"
            >
              {canLoadHistory ? "Load History" : "History Loaded"}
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

/**
 * `MessageScrollerItem` can be animated directly. Create a motion version of the
 * item, keep `messageId` and `scrollAnchor` on it, and use transform and opacity
 * for the entrance.
 *
 * A common chat pattern is to animate the user's message when it is sent, then let
 * the assistant reply stream into a regular row below it. Start the user row below
 * its final position so it feels like it rises from the live edge of the viewport.
 *
 * ```tsx
 * const MotionMessageScrollerItem = motion.create(MessageScrollerItem)
 * ```
 *
 * Avoid animating height, margin, or padding for row entrances; those changes can
 * fight the scroller's positioning work. If the reader prefers reduced motion,
 * skip the entrance animation and keep the scroll behavior the same.
 */
export const Animation = meta.story(() => {
  const chat = createChat()
    .user("Can user messages pop in like iMessage without breaking anchoring?")
    .sleep(1000)
    .assistant(
      "Yes. Animate the user row with transform and opacity, and let the assistant response stream normally below it.\n\nThat keeps the row measurement predictable while still giving the newly sent bubble a more tactile entrance."
    )
    .user("What makes the animation feel more like iMessage?")
    .sleep(1000)
    .assistant(
      "Use a quick spring from the trailing edge: a little scale, a small upward move, and no layout animation.\n\nThe bubble feels tactile, but the measured row stays predictable, so anchoring and auto-scroll do not have to fight a changing layout."
    )
    .user("Can I switch between presets while testing the same thread?")
    .sleep(1000)
    .assistant(
      "Yes. Keep the conversation in place while you change the preset, then send the next message to compare the new entrance against the same context.\n\nThat makes it easier to judge the difference between a subtle fade, a snappy pop, and a more dramatic 3D tilt without rebuilding the scenario each time."
    )

  const initialMessages = chat.get(0)

  const transport = chat.transport({ delayMs: 15 })

  const { messages, sendMessage, setMessages, status } = useChat({
    messages: initialMessages,
    transport,
  })
  const [presetId, setPresetId] = React.useState<MessageAnimationId>("fade")
  const nextMessage = chat.next(messages)
  const isBusy = status === "submitted" || status === "streaming"
  const preset = MESSAGE_ANIMATIONS[presetId as MessageAnimationId]

  return (
    <div className="relative flex flex-col gap-4">
      <Card className="mx-auto h-140 w-full max-w-sm gap-0">
        <CardHeader className="border-b">
          <CardTitle>Animation</CardTitle>
          <CardDescription>
            Choose how user messages are animated when they are added to the
            conversation.
          </CardDescription>
          <CardAction className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Reset animated messages"
              disabled={messages.length === 0 || isBusy}
              onClick={() => setMessages(initialMessages)}
            >
              <RotateCwIcon />
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="min-h-0 flex-1 overflow-hidden p-0">
          {messages.length === 0 ? (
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
                  <MessageScrollerContent
                    aria-busy={isBusy}
                    className="p-(--card-spacing)"
                  >
                    {messages.map((message) => (
                      <MessageAnimated
                        key={message.id}
                        message={message}
                        animationPreset={preset}
                        userVariant="muted"
                        assistantVariant="ghost"
                      />
                    ))}
                  </MessageScrollerContent>
                </MessageScrollerViewport>
                <MessageScrollerButton />
              </MessageScroller>
            </MessageScrollerProvider>
          )}
        </CardContent>
        <CardFooter className="border-t">
          <Select
            value={presetId}
            onValueChange={(value) => {
              setPresetId(value as MessageAnimationId)
            }}
          >
            <SelectTrigger aria-label="Animation preset">
              <SelectValue>{preset.name}</SelectValue>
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
            disabled={!nextMessage || isBusy}
            onClick={() => {
              if (!nextMessage || isBusy) {
                return
              }

              void sendMessage(nextMessage)
            }}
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

/**
 * Search results, permalinks, outline items, and toolbar buttons often need to
 * drive the transcript from outside the message list. Use `useMessageScroller` for
 * those controls. Because the hooks read from `MessageScrollerProvider`, they work
 * in any component inside the provider, including controls rendered outside the
 * `MessageScroller` frame.
 *
 * ```tsx
 * import { useMessageScroller } from "@/components/ui/message-scroller"
 * ```
 *
 * ```tsx
 * const { scrollToMessage, scrollToEnd, scrollToStart } = useMessageScroller()
 * ```
 *
 * `scrollToMessage` targets the `messageId` on `MessageScrollerItem`, so rows that
 * need to be addressable should have stable ids. `scrollToMessage` returns `false`
 * when the target is not mounted and cannot be queued.
 *
 * `scrollToMessage` can queue a target before items exist, which covers
 * client-resolved permalinks while the transcript mounts. After rows have mounted,
 * a missing id returns `false` instead of starting a guessed retry loop. A `true`
 * result means the scroll ran or was queued, not that the row is already in view.
 */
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
                        We&apos;re seeing activation dip after works...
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
                        What should I compare before we change ...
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
                        What&apos;s the risk if we delay the invite ...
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
                          <BubbleContent className="space-y-2">
                            <p className="whitespace-pre-wrap">
                              We&apos;re seeing activation dip after workspace
                              creation. Can you help me find the likely step?
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="msg-1" scrollAnchor={false}>
                    <Message align="start">
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent className="space-y-2">
                            <p className="whitespace-pre-wrap">
                              The sharpest drop is between creating the
                              workspace and inviting the first teammate.
                            </p>
                            <p className="whitespace-pre-wrap">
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
                          <BubbleContent className="space-y-2">
                            <p className="whitespace-pre-wrap">
                              What should I compare before we change the
                              onboarding flow?
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="msg-2" scrollAnchor={false}>
                    <Message align="start">
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent className="space-y-2">
                            <p className="whitespace-pre-wrap">
                              Compare three cohorts:
                            </p>
                            <p className="whitespace-pre-wrap">
                              {
                                "1. Users who choose a template before inviting teammates.\n2. Users who start from a blank workspace.\n3. Users who skip invites and return within 24 hours."
                              }
                            </p>
                            <p className="whitespace-pre-wrap">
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
                          <BubbleContent className="space-y-2">
                            <p className="whitespace-pre-wrap">
                              Can you turn that into an experiment?
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="msg-3" scrollAnchor={false}>
                    <Message align="start">
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent className="space-y-2">
                            <p className="whitespace-pre-wrap">
                              Yes. Create a variant that shows a short checklist
                              after workspace creation:
                            </p>
                            <p className="whitespace-pre-wrap">
                              {
                                "- Pick a template.\n- Add one project detail.\n- Invite a teammate when the workspace has context."
                              }
                            </p>
                            <p className="whitespace-pre-wrap">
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
                          <BubbleContent className="space-y-2">
                            <p className="whitespace-pre-wrap">
                              What&apos;s the risk if we delay the invite
                              prompt?
                            </p>
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                  <MessageScrollerItem messageId="msg-4" scrollAnchor={false}>
                    <Message align="start">
                      <MessageContent>
                        <Bubble variant="ghost">
                          <BubbleContent className="space-y-2">
                            <p className="whitespace-pre-wrap">
                              The main risk is reducing team creation for
                              accounts that already know who they want to
                              invite.
                            </p>
                            <p className="whitespace-pre-wrap">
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

/**
 * Use `useMessageScrollerVisibility` to track the reader's position in the
 * conversation. A common example is a table-of-contents or a jump menu that
 * highlights the current anchored turn.
 *
 * ```tsx
 * import { useMessageScrollerVisibility } from "@/components/ui/message-scroller"
 * ```
 *
 * ```tsx
 * const { currentAnchorId, visibleMessageIds } = useMessageScrollerVisibility()
 * ```
 *
 * `currentAnchorId` answers "where am I" by reporting the current anchored turn,
 * and it stays set after that anchor scrolls above the viewport. `visibleMessageIds`
 * answers "what is on screen", in document order.
 *
 * Visibility is pay-for-what-you-use. Tracking only runs while something
 * subscribes to `useMessageScrollerVisibility`, and rows need a `messageId` to
 * participate.
 */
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
                            <BubbleContent className="space-y-2">
                              <p className="whitespace-pre-wrap">
                                Review the incident handoff and tell me what to
                                read first.
                              </p>
                            </BubbleContent>
                          </Bubble>
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                    <MessageScrollerItem messageId="msg-1" scrollAnchor={false}>
                      <Message align="start">
                        <MessageContent>
                          <Bubble variant="ghost">
                            <BubbleContent className="space-y-2">
                              <p className="whitespace-pre-wrap">
                                Start with the summary and the impact section.
                                The regression affected the upload queue, but
                                the recovery path completed for every queued
                                job.
                              </p>
                            </BubbleContent>
                          </Bubble>
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                    <MessageScrollerItem messageId="vis-impact" scrollAnchor>
                      <Message align="end">
                        <MessageContent>
                          <Bubble variant="muted">
                            <BubbleContent className="space-y-2">
                              <p className="whitespace-pre-wrap">
                                What was the customer impact?
                              </p>
                            </BubbleContent>
                          </Bubble>
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                    <MessageScrollerItem messageId="msg-2" scrollAnchor={false}>
                      <Message align="start">
                        <MessageContent>
                          <Bubble variant="ghost">
                            <BubbleContent className="space-y-2">
                              <p className="whitespace-pre-wrap">
                                Impact was limited to delayed processing.
                              </p>
                              <p className="whitespace-pre-wrap">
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
                            <BubbleContent className="space-y-2">
                              <p className="whitespace-pre-wrap">
                                What actions are open?
                              </p>
                            </BubbleContent>
                          </Bubble>
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                    <MessageScrollerItem messageId="msg-3" scrollAnchor={false}>
                      <Message align="start">
                        <MessageContent>
                          <Bubble variant="ghost">
                            <BubbleContent className="space-y-2">
                              <p className="whitespace-pre-wrap">
                                Keep the retry window enabled until the next
                                deploy, then add a queue-depth alert as the
                                long-term fix.
                              </p>
                              <p className="whitespace-pre-wrap">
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
                            <BubbleContent className="space-y-2">
                              <p className="whitespace-pre-wrap">
                                Give me the follow-up checklist.
                              </p>
                            </BubbleContent>
                          </Bubble>
                        </MessageContent>
                      </Message>
                    </MessageScrollerItem>
                    <MessageScrollerItem messageId="msg-4" scrollAnchor={false}>
                      <Message align="start">
                        <MessageContent>
                          <Bubble variant="ghost">
                            <BubbleContent className="space-y-2">
                              <p className="whitespace-pre-wrap">
                                After that, compare the queue recovery graph
                                with the deploy timeline so the handoff shows
                                exactly when processing returned to baseline.
                                That makes it easier for support and engineering
                                to answer the same customer questions without
                                re-reading the whole incident thread.
                              </p>
                              <p className="whitespace-pre-wrap">
                                I would also add a short owner note beside each
                                follow-up item. The checklist is small, but
                                ownership keeps the retry-window decision, alert
                                tuning, and support macro from drifting into
                                separate follow-up conversations.
                              </p>
                              <p className="whitespace-pre-wrap">
                                Keep the retry window enabled until the next
                                deploy, then add a queue-depth alert as the
                                long-term fix.
                              </p>
                              <p className="whitespace-pre-wrap">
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
                    Review the incident handoff and tell me...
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

/**
 * Use `useMessageScrollerScrollable` when you need scroll state in JavaScript, such
 * as a status indicator or a custom "jump to latest" control. It reports which
 * edges the viewport can still scroll toward; "at the start/end" is the negation
 * (`!start` / `!end`), and "scrollable at all" is `start || end`. For styling the
 * scroller itself, prefer the `data-scrollable` attribute.
 *
 * ```tsx
 * import { useMessageScrollerScrollable } from "@/components/ui/message-scroller"
 * ```
 *
 * ```tsx
 * const { start, end } = useMessageScrollerScrollable()
 * ```
 */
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
                  <MessageAnimated
                    message={{
                      id: "scrollable-1",
                      role: "user",
                      text: "Review scroll checkpoint 1.",
                    }}
                    scrollAnchor
                    userVariant="muted"
                    assistantVariant="ghost"
                  />
                  <MessageAnimated
                    message={{
                      id: "scrollable-2",
                      role: "assistant",
                      text: "Checkpoint 2 is synced. The scrollable hook updates as the viewport moves.\n\nWhen the reader is at the first message, the footer should only point them down. Once they move into the middle of the transcript, it should explain that both directions are available.\n\nAt the latest message, the footer should switch again and only point them back up.",
                    }}
                    scrollAnchor={false}
                    userVariant="muted"
                    assistantVariant="ghost"
                  />
                  <MessageAnimated
                    message={{
                      id: "scrollable-3",
                      role: "user",
                      text: "Review scroll checkpoint 3.",
                    }}
                    scrollAnchor
                    userVariant="muted"
                    assistantVariant="ghost"
                  />
                  <MessageAnimated
                    message={{
                      id: "scrollable-4",
                      role: "assistant",
                      text: "Checkpoint 4 is synced. The scrollable hook updates as the viewport moves.\n\nWhen the reader is at the first message, the footer should only point them down. Once they move into the middle of the transcript, it should explain that both directions are available.\n\nAt the latest message, the footer should switch again and only point them back up.",
                    }}
                    scrollAnchor={false}
                    userVariant="muted"
                    assistantVariant="ghost"
                  />
                  <MessageAnimated
                    message={{
                      id: "scrollable-5",
                      role: "user",
                      text: "Review scroll checkpoint 5.",
                    }}
                    scrollAnchor
                    userVariant="muted"
                    assistantVariant="ghost"
                  />
                  <MessageAnimated
                    message={{
                      id: "scrollable-6",
                      role: "assistant",
                      text: "Checkpoint 6 is synced. The scrollable hook updates as the viewport moves.\n\nWhen the reader is at the first message, the footer should only point them down. Once they move into the middle of the transcript, it should explain that both directions are available.\n\nAt the latest message, the footer should switch again and only point them back up.",
                    }}
                    scrollAnchor={false}
                    userVariant="muted"
                    assistantVariant="ghost"
                  />
                  <MessageAnimated
                    message={{
                      id: "scrollable-7",
                      role: "user",
                      text: "Review scroll checkpoint 7.",
                    }}
                    scrollAnchor
                    userVariant="muted"
                    assistantVariant="ghost"
                  />
                  <MessageAnimated
                    message={{
                      id: "scrollable-8",
                      role: "assistant",
                      text: "Checkpoint 8 is synced. The scrollable hook updates as the viewport moves.\n\nWhen the reader is at the first message, the footer should only point them down. Once they move into the middle of the transcript, it should explain that both directions are available.\n\nAt the latest message, the footer should switch again and only point them back up.",
                    }}
                    scrollAnchor={false}
                    userVariant="muted"
                    assistantVariant="ghost"
                  />
                  <MessageAnimated
                    message={{
                      id: "scrollable-9",
                      role: "user",
                      text: "Review scroll checkpoint 9.",
                    }}
                    scrollAnchor
                    userVariant="muted"
                    assistantVariant="ghost"
                  />
                  <MessageAnimated
                    message={{
                      id: "scrollable-10",
                      role: "assistant",
                      text: "Checkpoint 10 is synced. The scrollable hook updates as the viewport moves.\n\nWhen the reader is at the first message, the footer should only point them down. Once they move into the middle of the transcript, it should explain that both directions are available.\n\nAt the latest message, the footer should switch again and only point them back up.",
                    }}
                    scrollAnchor={false}
                    userVariant="muted"
                    assistantVariant="ghost"
                  />
                  <MessageAnimated
                    message={{
                      id: "scrollable-11",
                      role: "user",
                      text: "Review scroll checkpoint 11.",
                    }}
                    scrollAnchor
                    userVariant="muted"
                    assistantVariant="ghost"
                  />
                  <MessageAnimated
                    message={{
                      id: "scrollable-12",
                      role: "assistant",
                      text: "Checkpoint 12 is synced. The scrollable hook updates as the viewport moves.\n\nWhen the reader is at the first message, the footer should only point them down. Once they move into the middle of the transcript, it should explain that both directions are available.\n\nAt the latest message, the footer should switch again and only point them back up.",
                    }}
                    scrollAnchor={false}
                    userVariant="muted"
                    assistantVariant="ghost"
                  />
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

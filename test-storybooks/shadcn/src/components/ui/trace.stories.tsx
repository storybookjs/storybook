import { Badge } from "@/components/ui/badge"
import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Button } from "@/components/ui/button"
import {
  CodeBlock,
  CodeBlockContent,
  CodeBlockLine,
} from "@/components/ui/code-block"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Message, MessageContent } from "@/components/ui/message"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace"
import { createChat, getMessageText } from "@/lib/ai"
import { useChat } from "@ai-sdk/react"
import { type UIDataTypes, type UIMessage } from "ai"
import {
  ArrowUpRightIcon,
  BrainIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleIcon,
  FilePenIcon,
  FilePlusIcon,
  FileTextIcon,
  FolderSearchIcon,
  GitBranchIcon,
  GitCommitHorizontalIcon,
  GlobeIcon,
  LoaderCircleIcon,
  SearchIcon,
  TerminalIcon,
} from "lucide-react"
import * as React from "react"

import preview from "#.storybook/preview"

/**
 * The building block for reasoning, tool calls, sources and more.
 *
 * `Trace` is a list of lines. Each line has an icon, a title, and an optional description and status. A line can expand to show more detail, link to a page, or open a dialog or sheet.
 *
 * Every line has the same shape, so reasoning, tool calls, sources and plans built from `Trace` look and behave the same.
 *
 * Use `Trace` for the steps an agent takes, like calling a tool, running a subagent or editing a file. Use [Message](/docs/components/base/message) for its reply, and [Marker](/docs/components/base/marker) for notes and dividers between turns.
 */
const meta = preview.meta({ title: "Components/Trace", component: Trace })

export const Demo = meta.story(() => {
  const chat = createChat<
    UIMessage<
      unknown,
      UIDataTypes,
      {
        runCommand: {
          input: { command: string }
          output: { stdout: string }
        }
      }
    >
  >()
    .user("Why does pnpm install fail in CI?")
    .assistant(({ writer }) => {
      writer.reasoning(
        "CI installs with a frozen lockfile, so the install stops when package.json and pnpm-lock.yaml disagree. I should check what the last commit changed, then reproduce the install.",
        { delayMs: 40 }
      )
      writer
        .tool("runCommand", { input: { command: "pnpm --version" } })
        .sleep(700)
        .output({ stdout: "10.18.0" })
      writer
        .tool("runCommand", {
          input: {
            command: "git diff --stat HEAD~1 -- package.json pnpm-lock.yaml",
          },
        })
        .sleep(900)
        .output({
          stdout:
            " package.json | 2 +-\n 1 file changed, 1 insertion(+), 1 deletion(-)",
        })
      writer
        .tool("runCommand", {
          input: { command: "pnpm install --frozen-lockfile" },
        })
        .sleep(1200)
        .error(
          'ERR_PNPM_OUTDATED_LOCKFILE  Cannot install with "frozen-lockfile" because pnpm-lock.yaml is not up to date with package.json'
        )
      writer.sourceUrl({
        url: "https://pnpm.io/cli/install#--frozen-lockfile",
        title: "pnpm install | pnpm.io",
      })
      writer.sourceUrl({
        url: "https://pnpm.io/continuous-integration",
        title: "Continuous Integration | pnpm.io",
      })
      writer.sleep(1000)
      writer.text(
        "The last commit bumped a version in package.json without updating pnpm-lock.yaml, so the frozen install fails. Run pnpm install locally and commit the lockfile."
      )
    })

  const transcript = chat.get()

  const transport = chat.transport({ delayMs: 20 })

  const { messages, sendMessage, setMessages, status } = useChat({
    messages: transcript,
    transport,
  })
  const busy = status === "submitted" || status === "streaming"
  const [open, setOpen] = React.useState<boolean>()

  return (
    <div className="flex min-h-72 w-full max-w-sm flex-col gap-4 py-6 text-sm">
      {messages.map((message) => {
        if (message.role === "user") {
          return (
            <Message key={message.id} align="end">
              <MessageContent>
                <Bubble align="end" variant="muted">
                  <BubbleContent>{getMessageText(message)}</BubbleContent>
                </Bubble>
              </MessageContent>
            </Message>
          )
        }

        const streaming = busy && message === messages.at(-1)
        const rows = message.parts.filter(
          (part) => part.type === "reasoning" || part.type === "tool-runCommand"
        )
        const sources = message.parts.filter(
          (part) => part.type === "source-url"
        )
        const text = getMessageText(message)

        return (
          <Message key={message.id}>
            <MessageContent className="gap-4">
              {rows.length + sources.length > 0 && (
                <Trace>
                  {rows.map((part, index) =>
                    part.type === "reasoning" ? (
                      part.text.length === 0 ? (
                        <TraceLine
                          key={index}
                          status={
                            streaming && part.state === "streaming"
                              ? "running"
                              : undefined
                          }
                        >
                          <TraceIcon>
                            {streaming && part.state === "streaming" ? (
                              <LoaderCircleIcon className="animate-spin" />
                            ) : (
                              <CircleCheckIcon />
                            )}
                          </TraceIcon>
                          <TraceTitle>
                            {streaming && part.state === "streaming"
                              ? "Thinking"
                              : "Thought for 5s"}
                          </TraceTitle>
                        </TraceLine>
                      ) : (
                        <TraceCollapsible
                          key={index}
                          open={
                            open ?? (streaming && part.state === "streaming")
                          }
                          onOpenChange={setOpen}
                        >
                          <TraceCollapsibleTrigger>
                            <TraceLine
                              status={
                                streaming && part.state === "streaming"
                                  ? "running"
                                  : undefined
                              }
                            >
                              <TraceIcon>
                                {streaming && part.state === "streaming" ? (
                                  <LoaderCircleIcon className="animate-spin" />
                                ) : (
                                  <CircleCheckIcon />
                                )}
                              </TraceIcon>
                              <TraceTitle>
                                {streaming && part.state === "streaming"
                                  ? "Thinking"
                                  : "Thought for 5s"}
                              </TraceTitle>
                            </TraceLine>
                          </TraceCollapsibleTrigger>
                          <TraceCollapsibleContent className="whitespace-pre-wrap">
                            {part.text}
                          </TraceCollapsibleContent>
                        </TraceCollapsible>
                      )
                    ) : part.type === "tool-runCommand" ? (
                      part.state === "output-available" ||
                      part.state === "output-error" ? (
                        <TraceCollapsible
                          key={part.toolCallId}
                          defaultOpen={index === 2}
                        >
                          <TraceCollapsibleTrigger>
                            <TraceLine
                              status={
                                part.state === "output-error"
                                  ? "error"
                                  : undefined
                              }
                            >
                              <TraceIcon>
                                {part.state === "output-error" ? (
                                  <CircleAlertIcon />
                                ) : (
                                  <CircleCheckIcon />
                                )}
                              </TraceIcon>
                              <TraceTitle>
                                {part.state === "output-error"
                                  ? "Failed to run"
                                  : "Ran"}{" "}
                                {part.input?.command}
                              </TraceTitle>
                            </TraceLine>
                          </TraceCollapsibleTrigger>
                          <TraceCollapsibleContent>
                            {part.state === "output-error" ? (
                              <CodeBlock size="sm" variant="destructive">
                                <CodeBlockContent wrap className="max-h-64">
                                  {part.errorText}
                                </CodeBlockContent>
                              </CodeBlock>
                            ) : (
                              <CodeBlock size="sm">
                                <CodeBlockContent wrap className="max-h-64">
                                  {part.output.stdout}
                                </CodeBlockContent>
                              </CodeBlock>
                            )}
                          </TraceCollapsibleContent>
                        </TraceCollapsible>
                      ) : (
                        <TraceLine
                          key={part.toolCallId}
                          status={streaming ? "running" : "error"}
                        >
                          <TraceIcon>
                            {streaming ? (
                              <LoaderCircleIcon className="animate-spin" />
                            ) : (
                              <CircleAlertIcon />
                            )}
                          </TraceIcon>
                          <TraceTitle>
                            {streaming ? "Running" : "Failed to run"}{" "}
                            {part.input?.command}
                          </TraceTitle>
                        </TraceLine>
                      )
                    ) : null
                  )}
                  {sources.length > 0 && (
                    <TraceCollapsible>
                      <TraceCollapsibleTrigger>
                        <TraceLine
                          status={
                            streaming && text.length === 0
                              ? "running"
                              : undefined
                          }
                        >
                          <TraceIcon>
                            {streaming && text.length === 0 ? (
                              <LoaderCircleIcon className="animate-spin" />
                            ) : (
                              <GlobeIcon />
                            )}
                          </TraceIcon>
                          <TraceTitle>
                            {streaming && text.length === 0 ? "Using" : "Used"}{" "}
                            {sources.length} sources
                          </TraceTitle>
                        </TraceLine>
                      </TraceCollapsibleTrigger>
                      <TraceCollapsibleContent>
                        <Trace>
                          {sources.map((source) => (
                            <a
                              key={source.url}
                              href={source.url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <TraceLine>
                                <TraceIcon>
                                  <GlobeIcon />
                                </TraceIcon>
                                <TraceTitle>
                                  {source.title ?? new URL(source.url).hostname}
                                  <span className="sr-only">
                                    {" "}
                                    (opens in a new tab)
                                  </span>
                                </TraceTitle>
                                <TraceIcon>
                                  <ArrowUpRightIcon />
                                </TraceIcon>
                              </TraceLine>
                            </a>
                          ))}
                        </Trace>
                      </TraceCollapsibleContent>
                    </TraceCollapsible>
                  )}
                </Trace>
              )}
              {text && <p>{text}</p>}
            </MessageContent>
          </Message>
        )
      })}
      {!busy && (
        <Button
          variant="outline"
          size="sm"
          className="mt-auto self-start"
          onClick={() => {
            setOpen(undefined)
            setMessages([])
            sendMessage(chat.get(1)[0])
          }}
        >
          Replay
        </Button>
      )}
    </div>
  )
})

/** Use a `TraceLine` on its own for a step with no detail to show. It reads as plain text. */
export const Static = meta.story(() => (
  <Trace className="max-w-sm">
    <TraceLine>
      <TraceIcon>
        <GitBranchIcon />
      </TraceIcon>
      <TraceTitle>Created branch fix/frozen-lockfile</TraceTitle>
    </TraceLine>
  </Trace>
))

/**
 * Set `status` on `TraceLine` when a step is running, has failed or hasn't started yet.
 *
 * | Status      | Use for                                                                       |
 * | ----------- | ----------------------------------------------------------------------------- |
 * | none        | Work that is done: "Ran pnpm install".                                        |
 * | `"error"`   | Work that failed. Say so in the title: "Failed to run pnpm lint".             |
 * | `"running"` | Work in progress. Write the title in the present tense: "Running pnpm build". |
 * | `"pending"` | Work that has not started, such as a plan step: "Run pnpm test".              |
 */
export const Status = meta.story(() => (
  <Trace className="max-w-sm">
    <TraceLine>
      <TraceIcon>
        <CircleCheckIcon />
      </TraceIcon>
      <TraceTitle>Ran pnpm install</TraceTitle>
    </TraceLine>
    <TraceLine status="error">
      <TraceIcon>
        <CircleAlertIcon />
      </TraceIcon>
      <TraceTitle>Failed to run pnpm lint</TraceTitle>
    </TraceLine>
    <TraceLine status="running">
      <TraceIcon>
        <LoaderCircleIcon className="animate-spin" />
      </TraceIcon>
      <TraceTitle>Running pnpm build</TraceTitle>
    </TraceLine>
    <TraceLine status="pending">
      <TraceIcon>
        <CircleIcon />
      </TraceIcon>
      <TraceTitle>Run pnpm test</TraceTitle>
    </TraceLine>
  </Trace>
))

/** Put secondary text such as a diff stat, a duration or a count in a `TraceDescription` after the `TraceTitle`. It does not truncate. */
export const Description = meta.story(() => (
  <Trace className="max-w-sm">
    <TraceLine>
      <TraceIcon>
        <FilePenIcon />
      </TraceIcon>
      <TraceTitle>
        Edited components/settings/notification-preferences-form.tsx
      </TraceTitle>
      <TraceDescription className="font-mono">+48 −12</TraceDescription>
    </TraceLine>
    <TraceLine>
      <TraceIcon>
        <TerminalIcon />
      </TraceIcon>
      <TraceTitle>Ran pnpm test</TraceTitle>
      <TraceDescription>14s</TraceDescription>
    </TraceLine>
    <TraceLine>
      <TraceIcon>
        <SearchIcon />
      </TraceIcon>
      <TraceTitle>Searched for useChat</TraceTitle>
      <TraceDescription>8 results</TraceDescription>
    </TraceLine>
  </Trace>
))

/** Wrap the line in a `TraceCollapsible` to show more detail when it expands. Put the `TraceLine` inside `TraceCollapsibleTrigger` and the detail in `TraceCollapsibleContent`. */
export const Collapsible = meta.story(() => (
  <div className="w-full max-w-sm">
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <TraceLine>
          <TraceIcon>
            <TerminalIcon />
          </TraceIcon>
          <TraceTitle>Ran node --version</TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <CodeBlock size="sm">
          <CodeBlockContent wrap className="max-h-64">
            {"$ node --version\nv24.18.0"}
          </CodeBlockContent>
        </CodeBlock>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  </div>
))

/**
 * Rows start closed. Use `defaultOpen` on `TraceCollapsible` to start open, or `open` with `onOpenChange` to control a row.
 *
 * To open a row while it streams and let the reader's click win, pass `open ?? running`.
 *
 * ```tsx showLineNumbers
 * const [open, setOpen] = React.useState<boolean>()
 *
 * <TraceCollapsible
 *   open={open ?? running}
 *   onOpenChange={setOpen}
 * >
 *   <TraceCollapsibleTrigger>
 *     <TraceLine status={running ? "running" : undefined}>…</TraceLine>
 *   </TraceCollapsibleTrigger>
 *   <TraceCollapsibleContent>{text}</TraceCollapsibleContent>
 * </TraceCollapsible>
 * ```
 */
export const Open = meta.story(() => {
  const [open, setOpen] = React.useState(false)

  return (
    <div className="flex w-full max-w-sm flex-col items-start gap-4">
      <TraceCollapsible defaultOpen>
        <TraceCollapsibleTrigger>
          <TraceLine>
            <TraceIcon>
              <TerminalIcon />
            </TraceIcon>
            <TraceTitle>Ran node --version</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <CodeBlock size="sm">
            <CodeBlockContent wrap className="max-h-64">
              {"$ node --version\nv24.18.0"}
            </CodeBlockContent>
          </CodeBlock>
        </TraceCollapsibleContent>
      </TraceCollapsible>
      <TraceCollapsible open={open} onOpenChange={setOpen}>
        <TraceCollapsibleTrigger>
          <TraceLine>
            <TraceIcon>
              <TerminalIcon />
            </TraceIcon>
            <TraceTitle>Ran pnpm --version</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <CodeBlock size="sm">
            <CodeBlockContent wrap className="max-h-64">
              {"$ pnpm --version\n10.33.4"}
            </CodeBlockContent>
          </CodeBlock>
        </TraceCollapsibleContent>
      </TraceCollapsible>
      <Button variant="outline" size="sm" onClick={() => setOpen(!open)}>
        {open ? "Hide" : "Show"} the pnpm output
      </Button>
    </div>
  )
})

/**
 * Wrap the `TraceLine` in an anchor. For a new tab, use an arrow-up-right icon and sr-only "(opens in a new tab)".
 *
 * ```tsx showLineNumbers
 * <a href="https://docs.astro.build" target="_blank" rel="noreferrer">
 *   <TraceLine>
 *     <TraceTitle>
 *       Install Astro
 *       <span className="sr-only"> (opens in a new tab)</span>
 *     </TraceTitle>
 *     <TraceIcon>
 *       <ArrowUpRightIcon />
 *     </TraceIcon>
 *   </TraceLine>
 * </a>
 * ```
 */
export const Link = meta.story(() => (
  <Trace className="max-w-sm">
    <a href="#link">
      <TraceLine>
        <TraceIcon>
          <FileTextIcon />
        </TraceIcon>
        <TraceTitle>Read apps/v4/lib/docs.ts</TraceTitle>
        <TraceIcon>
          <ChevronRightIcon />
        </TraceIcon>
      </TraceLine>
    </a>
    <a
      href="https://docs.astro.build/en/install-and-setup/"
      target="_blank"
      rel="noreferrer"
    >
      <TraceLine>
        <TraceIcon>
          <GlobeIcon />
        </TraceIcon>
        <TraceTitle>
          Install Astro | docs.astro.build
          <span className="sr-only"> (opens in a new tab)</span>
        </TraceTitle>
        <TraceIcon>
          <ArrowUpRightIcon />
        </TraceIcon>
      </TraceLine>
    </a>
  </Trace>
))

/**
 * Wrap the `TraceLine` in the dialog's trigger. The dialog owns its open state, Escape and focus return.
 *
 * ```tsx showLineNumbers
 * <Dialog>
 *   <DialogTrigger>
 *     <TraceLine>
 *       <TraceTitle>Searched the web for cache keys</TraceTitle>
 *       <TraceIcon>
 *         <ChevronRightIcon />
 *       </TraceIcon>
 *     </TraceLine>
 *   </DialogTrigger>
 *   <DialogContent>…</DialogContent>
 * </Dialog>
 * ```
 */
export const TraceDialog = meta.story(() => (
  <Trace className="max-w-sm">
    <Dialog>
      <DialogTrigger>
        <TraceLine>
          <TraceIcon>
            <GlobeIcon />
          </TraceIcon>
          <TraceTitle>Searched the web for cache keys</TraceTitle>
          <TraceIcon>
            <ChevronRightIcon />
          </TraceIcon>
        </TraceLine>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Searched the web for cache keys</DialogTitle>
          <DialogDescription>
            Three results were used in the response.
          </DialogDescription>
        </DialogHeader>
        <Trace>
          <a
            href="https://nextjs.org/docs/app/guides/caching"
            target="_blank"
            rel="noreferrer"
          >
            <TraceLine>
              <TraceIcon>
                <GlobeIcon />
              </TraceIcon>
              <TraceTitle>
                Caching build outputs
                <span className="sr-only"> (opens in a new tab)</span>
              </TraceTitle>
              <TraceIcon>
                <ArrowUpRightIcon />
              </TraceIcon>
            </TraceLine>
          </a>
          <a
            href="https://nextjs.org/docs/app/api-reference/components/image"
            target="_blank"
            rel="noreferrer"
          >
            <TraceLine>
              <TraceIcon>
                <GlobeIcon />
              </TraceIcon>
              <TraceTitle>
                Image optimization reference
                <span className="sr-only"> (opens in a new tab)</span>
              </TraceTitle>
              <TraceIcon>
                <ArrowUpRightIcon />
              </TraceIcon>
            </TraceLine>
          </a>
          <a
            href="https://vercel.com/docs/deploy-hooks"
            target="_blank"
            rel="noreferrer"
          >
            <TraceLine>
              <TraceIcon>
                <GlobeIcon />
              </TraceIcon>
              <TraceTitle>
                Deploy hooks and cache keys
                <span className="sr-only"> (opens in a new tab)</span>
              </TraceTitle>
              <TraceIcon>
                <ArrowUpRightIcon />
              </TraceIcon>
            </TraceLine>
          </a>
        </Trace>
      </DialogContent>
    </Dialog>
  </Trace>
))

/** The same shape as the dialog. Drawer and Popover work the same way. */
export const TraceSheet = meta.story(() => (
  <Trace className="max-w-sm">
    <Sheet>
      <SheetTrigger>
        <TraceLine>
          <TraceIcon>
            <FolderSearchIcon />
          </TraceIcon>
          <TraceTitle>Explored 4 files</TraceTitle>
          <TraceIcon>
            <ChevronRightIcon />
          </TraceIcon>
        </TraceLine>
      </SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Explored 4 files</SheetTitle>
          <SheetDescription>
            Files read while preparing the response.
          </SheetDescription>
        </SheetHeader>
        <ul className="flex flex-col gap-2 px-6 font-mono text-xs">
          <li>apps/v4/lib/docs.ts</li>
          <li>apps/v4/lib/components.ts</li>
          <li>apps/v4/next.config.mjs</li>
          <li>apps/v4/package.json</li>
        </ul>
      </SheetContent>
    </Sheet>
  </Trace>
))

/** Put rows that sit next to each other in a `Trace`. It also styles any trigger or link that wraps a `TraceLine`. */
export const Group = meta.story(() => (
  <Trace className="max-w-sm">
    <TraceLine>
      <TraceIcon>
        <SearchIcon />
      </TraceIcon>
      <TraceTitle>Searched for minimumReleaseAge</TraceTitle>
    </TraceLine>
    <TraceLine>
      <TraceIcon>
        <FileTextIcon />
      </TraceIcon>
      <TraceTitle>Read pnpm-workspace.yaml</TraceTitle>
    </TraceLine>
    <TraceLine>
      <TraceIcon>
        <TerminalIcon />
      </TraceIcon>
      <TraceTitle>Ran pnpm install</TraceTitle>
    </TraceLine>
  </Trace>
))

/**
 * A collapsible row whose detail is a `Trace` of link rows.
 *
 * See [Sources](/docs/ai-elements/base/sources) for more examples.
 */
export const Sources = meta.story(() => (
  <div className="w-full max-w-sm">
    <TraceCollapsible defaultOpen>
      <TraceCollapsibleTrigger>
        <TraceLine>
          <TraceIcon>
            <GlobeIcon />
          </TraceIcon>
          <TraceTitle>Used 3 sources</TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <Trace>
          <a
            href="https://docs.astro.build/en/install-and-setup/"
            target="_blank"
            rel="noreferrer"
          >
            <TraceLine>
              <TraceIcon>
                <GlobeIcon />
              </TraceIcon>
              <TraceTitle>
                Install Astro | docs.astro.build
                <span className="sr-only"> (opens in a new tab)</span>
              </TraceTitle>
              <TraceIcon>
                <ArrowUpRightIcon />
              </TraceIcon>
            </TraceLine>
          </a>
          <a
            href="https://www.npmjs.com/package/create-astro"
            target="_blank"
            rel="noreferrer"
          >
            <TraceLine>
              <TraceIcon>
                <GlobeIcon />
              </TraceIcon>
              <TraceTitle>
                create-astro | npmjs.com
                <span className="sr-only"> (opens in a new tab)</span>
              </TraceTitle>
              <TraceIcon>
                <ArrowUpRightIcon />
              </TraceIcon>
            </TraceLine>
          </a>
          <a
            href="https://pnpm.io/settings#minimumreleaseage"
            target="_blank"
            rel="noreferrer"
          >
            <TraceLine>
              <TraceIcon>
                <GlobeIcon />
              </TraceIcon>
              <TraceTitle>
                Settings: minimumReleaseAge | pnpm.io
                <span className="sr-only"> (opens in a new tab)</span>
              </TraceTitle>
              <TraceIcon>
                <ArrowUpRightIcon />
              </TraceIcon>
            </TraceLine>
          </a>
        </Trace>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  </div>
))

/**
 * A chain of thought is a collapsible row with step rows inside. Set the parent's status and title from its children.
 *
 * See [Chain of Thought](/docs/ai-elements/base/chain-of-thought) and [Task](/docs/ai-elements/base/task) for more examples.
 */
export const Steps = meta.story(() => (
  <div className="w-full max-w-sm">
    <TraceCollapsible defaultOpen>
      <TraceCollapsibleTrigger>
        <TraceLine status="running">
          <TraceTitle>Looking into the slow deploy</TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent keepMounted>
        <Trace>
          <TraceCollapsible>
            <TraceCollapsibleTrigger>
              <TraceLine>
                <TraceIcon>
                  <SearchIcon />
                </TraceIcon>
                <TraceTitle>Searched for the checkout build log</TraceTitle>
              </TraceLine>
            </TraceCollapsibleTrigger>
            <TraceCollapsibleContent className="flex flex-wrap gap-1.5">
              <Badge variant="secondary">vercel.com</Badge>
              <Badge variant="secondary">github.com</Badge>
            </TraceCollapsibleContent>
          </TraceCollapsible>
          <a href="#steps">
            <TraceLine>
              <TraceIcon>
                <FileTextIcon />
              </TraceIcon>
              <TraceTitle>Read the last twelve deploys</TraceTitle>
              <TraceIcon>
                <ChevronRightIcon />
              </TraceIcon>
            </TraceLine>
          </a>
          <TraceCollapsible>
            <TraceCollapsibleTrigger>
              <TraceLine status="running">
                <TraceIcon>
                  <SearchIcon />
                </TraceIcon>
                <TraceTitle>Searching for the cache key</TraceTitle>
              </TraceLine>
            </TraceCollapsibleTrigger>
            <TraceCollapsibleContent>
              <CodeBlock size="sm">
                <CodeBlockContent wrap className="max-h-64">
                  cache key image optimization
                </CodeBlockContent>
              </CodeBlock>
            </TraceCollapsibleContent>
          </TraceCollapsible>
        </Trace>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  </div>
))

/** A commit is a collapsible row with a line for each changed file. Say what changed in the title, Added, Edited or Deleted, and put the line counts in the description. Each file opens its diff in a [Sheet](#sheet). */
export const Commit = meta.story(() => (
  <Trace className="max-w-sm">
    <TraceCollapsible defaultOpen>
      <TraceCollapsibleTrigger>
        <TraceLine>
          <TraceIcon>
            <GitCommitHorizontalIcon />
          </TraceIcon>
          <TraceTitle>Committed a1b2c3: Fix the login redirect</TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <Trace>
          <Sheet>
            <SheetTrigger>
              <TraceLine>
                <TraceIcon>
                  <FilePenIcon />
                </TraceIcon>
                <TraceTitle>Edited app/login/page.tsx</TraceTitle>
                <TraceDescription className="font-mono">+2 −2</TraceDescription>
                <TraceIcon>
                  <ChevronRightIcon />
                </TraceIcon>
              </TraceLine>
            </SheetTrigger>
            <SheetContent>
              <SheetHeader>
                <SheetTitle className="font-mono">
                  app/login/page.tsx
                </SheetTitle>
                <SheetDescription>2 additions, 2 deletions</SheetDescription>
              </SheetHeader>
              <CodeBlock className="mx-6 mb-6 w-auto">
                <CodeBlockContent>
                  <CodeBlockLine className="text-muted-foreground">
                    {
                      "@@ -14,7 +14,7 @@ export default async function LoginPage({"
                    }
                  </CodeBlockLine>
                  <CodeBlockLine>{"  searchParams,"}</CodeBlockLine>
                  <CodeBlockLine>{"}) {"}</CodeBlockLine>
                  <CodeBlockLine>
                    {"  const { next } = await searchParams"}
                  </CodeBlockLine>
                  <CodeBlockLine variant="removed">
                    {"  const redirectTo ="}
                  </CodeBlockLine>
                  <CodeBlockLine variant="removed">
                    {'    next && next.startsWith("/") ? next : "/"'}
                  </CodeBlockLine>
                  <CodeBlockLine variant="added">
                    {"  const redirectTo = safeRedirect(next)"}
                  </CodeBlockLine>
                  <CodeBlockLine variant="added" />
                  <CodeBlockLine>
                    {"  return <LoginForm redirectTo={redirectTo} />"}
                  </CodeBlockLine>
                  <CodeBlockLine>{"}"}</CodeBlockLine>
                </CodeBlockContent>
              </CodeBlock>
            </SheetContent>
          </Sheet>
          <Sheet>
            <SheetTrigger>
              <TraceLine>
                <TraceIcon>
                  <FilePlusIcon />
                </TraceIcon>
                <TraceTitle>Added lib/auth/redirect.ts</TraceTitle>
                <TraceDescription className="font-mono">+7 −0</TraceDescription>
                <TraceIcon>
                  <ChevronRightIcon />
                </TraceIcon>
              </TraceLine>
            </SheetTrigger>
            <SheetContent>
              <SheetHeader>
                <SheetTitle className="font-mono">
                  lib/auth/redirect.ts
                </SheetTitle>
                <SheetDescription>7 additions, 0 deletions</SheetDescription>
              </SheetHeader>
              <CodeBlock className="mx-6 mb-6 w-auto">
                <CodeBlockContent>
                  <CodeBlockLine className="text-muted-foreground">
                    @@ -0,0 +1,7 @@
                  </CodeBlockLine>
                  <CodeBlockLine variant="added">
                    {"export function safeRedirect(next: string | undefined) {"}
                  </CodeBlockLine>
                  <CodeBlockLine variant="added">
                    {
                      '  if (!next || !next.startsWith("/") || next.startsWith("//")) {'
                    }
                  </CodeBlockLine>
                  <CodeBlockLine variant="added">
                    {'    return "/"'}
                  </CodeBlockLine>
                  <CodeBlockLine variant="added">{"  }"}</CodeBlockLine>
                  <CodeBlockLine variant="added" />
                  <CodeBlockLine variant="added">
                    {"  return next"}
                  </CodeBlockLine>
                  <CodeBlockLine variant="added">{"}"}</CodeBlockLine>
                </CodeBlockContent>
              </CodeBlock>
            </SheetContent>
          </Sheet>
        </Trace>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  </Trace>
))

/** Three levels: the turn, a summary, and the rows. Text between steps sits between two `Trace` lists. */
export const Turn = meta.story(() => (
  <div className="w-full max-w-sm">
    <TraceCollapsible defaultOpen>
      <TraceCollapsibleTrigger>
        <TraceLine status="error">
          <TraceTitle>Worked for 2m 4s, 1 command failed</TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent keepMounted className="flex flex-col gap-2">
        <Trace>
          <TraceCollapsible>
            <TraceCollapsibleTrigger>
              <TraceLine>
                <TraceIcon>
                  <BrainIcon />
                </TraceIcon>
                <TraceTitle>Thought</TraceTitle>
                <TraceDescription>12s</TraceDescription>
              </TraceLine>
            </TraceCollapsibleTrigger>
            <TraceCollapsibleContent className="whitespace-pre-wrap">
              I should check which package managers are installed before I
              scaffold anything.
            </TraceCollapsibleContent>
          </TraceCollapsible>
          <TraceCollapsible defaultOpen>
            <TraceCollapsibleTrigger>
              <TraceLine status="error">
                <TraceIcon>
                  <TerminalIcon />
                </TraceIcon>
                <TraceTitle>Ran 2 commands, 1 failed</TraceTitle>
              </TraceLine>
            </TraceCollapsibleTrigger>
            <TraceCollapsibleContent keepMounted>
              <Trace>
                <TraceLine>
                  <TraceIcon>
                    <TerminalIcon />
                  </TraceIcon>
                  <TraceTitle>Ran node --version</TraceTitle>
                </TraceLine>
                <TraceCollapsible>
                  <TraceCollapsibleTrigger>
                    <TraceLine status="error">
                      <TraceIcon>
                        <TerminalIcon />
                      </TraceIcon>
                      <TraceTitle>Failed to run pnpm --version</TraceTitle>
                    </TraceLine>
                  </TraceCollapsibleTrigger>
                  <TraceCollapsibleContent>
                    <CodeBlock size="sm" variant="destructive">
                      <CodeBlockContent wrap className="max-h-64">
                        command not found: pnpm
                      </CodeBlockContent>
                    </CodeBlock>
                  </TraceCollapsibleContent>
                </TraceCollapsible>
              </Trace>
            </TraceCollapsibleContent>
          </TraceCollapsible>
        </Trace>
        <p>Node is installed and pnpm is not. Reading the docs config.</p>
        <Trace>
          <a href="#turn">
            <TraceLine>
              <TraceIcon>
                <FileTextIcon />
              </TraceIcon>
              <TraceTitle>Read apps/v4/lib/docs.ts</TraceTitle>
              <TraceIcon>
                <ChevronRightIcon />
              </TraceIcon>
            </TraceLine>
          </a>
        </Trace>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  </div>
))

/**
 * Render a `reasoning` part from the AI SDK. The row is a `TraceLine` until the first text arrives. See [Open State](#open-state).
 *
 * See [Reasoning](/docs/ai-elements/base/reasoning) for more examples.
 */
export const Thinking = meta.story(() => {
  const chat = createChat()
    .user("Why is the checkout deploy so slow?")
    .assistant(({ writer }) => {
      writer.reasoning(
        "The build log shows install and compile finish in under a minute. Image optimization takes almost four, and it reruns on every deploy because the cache key includes the commit hash.",
        { delayMs: 60 }
      )
      writer.sleep(400)
      writer.text(
        "Image optimization is the bottleneck. Key its cache on the lockfile and the image directory instead of the commit hash."
      )
    })

  const initialMessages = chat.get(0)

  const transport = chat.transport({ delayMs: 20 })

  const { messages, sendMessage, setMessages, status } = useChat({
    messages: initialMessages,
    transport,
  })
  const nextMessage = chat.next(messages)
  const busy = status === "submitted" || status === "streaming"
  const [open, setOpen] = React.useState<boolean>()

  return (
    <div className="flex min-h-72 w-full max-w-sm flex-col gap-4 py-6 text-sm">
      {messages.map((message) => {
        if (message.role === "user") {
          return (
            <Message key={message.id} align="end">
              <MessageContent>
                <Bubble align="end" variant="muted">
                  <BubbleContent>{getMessageText(message)}</BubbleContent>
                </Bubble>
              </MessageContent>
            </Message>
          )
        }

        const live = status === "streaming" && message === messages.at(-1)

        return (
          <Message key={message.id}>
            <MessageContent className="gap-4">
              {message.parts.map((part, index) =>
                part.type === "reasoning" ? (
                  <Trace key={index}>
                    {part.text.length === 0 ? (
                      <TraceLine
                        status={
                          live && part.state === "streaming"
                            ? "running"
                            : undefined
                        }
                      >
                        <TraceIcon>
                          <BrainIcon />
                        </TraceIcon>
                        <TraceTitle>
                          {live && part.state === "streaming"
                            ? "Thinking"
                            : "Thought"}
                        </TraceTitle>
                      </TraceLine>
                    ) : (
                      <TraceCollapsible
                        open={open ?? (live && part.state === "streaming")}
                        onOpenChange={setOpen}
                      >
                        <TraceCollapsibleTrigger>
                          <TraceLine
                            status={
                              live && part.state === "streaming"
                                ? "running"
                                : undefined
                            }
                          >
                            <TraceIcon>
                              <BrainIcon />
                            </TraceIcon>
                            <TraceTitle>
                              {live && part.state === "streaming"
                                ? "Thinking"
                                : "Thought"}
                            </TraceTitle>
                          </TraceLine>
                        </TraceCollapsibleTrigger>
                        <TraceCollapsibleContent className="whitespace-pre-wrap">
                          {part.text}
                        </TraceCollapsibleContent>
                      </TraceCollapsible>
                    )}
                  </Trace>
                ) : part.type === "text" ? (
                  <p key={index}>{part.text}</p>
                ) : null
              )}
            </MessageContent>
          </Message>
        )
      })}
      {!busy && (
        <Button
          variant="outline"
          size="sm"
          className="mt-auto self-start"
          onClick={() => {
            if (nextMessage) {
              sendMessage(nextMessage)
            } else {
              setOpen(undefined)
              setMessages(initialMessages)
            }
          }}
        >
          {nextMessage ? "Send message" : "Reset"}
        </Button>
      )}
    </div>
  )
})

/**
 * Render tool parts from the AI SDK. Map the tool part as in [Tool](/docs/ai-elements/base/tool#states).
 *
 * See [Tool](/docs/ai-elements/base/tool) for more examples.
 */
export const ToolCalls = meta.story(() => {
  const chat = createChat()
    .user("Which package managers are installed?")
    .assistant(({ writer }) => {
      writer
        .tool("runCommand", {
          dynamic: true,
          input: { command: "node --version" },
        })
        .sleep(900)
        .output({ stdout: "v24.18.0" })
      writer
        .tool("runCommand", {
          dynamic: true,
          input: { command: "npm --version" },
        })
        .sleep(900)
        .output({ stdout: "11.6.2" })
      writer
        .tool("runCommand", {
          dynamic: true,
          input: { command: "pnpm --version" },
        })
        .sleep(900)
        .error("command not found: pnpm")
      writer.text("Node 24 and npm 11 are installed. pnpm is not.")
    })

  const initialMessages = chat.get(0)

  const transport = chat.transport({ delayMs: 20 })

  const { messages, sendMessage, setMessages, status } = useChat({
    messages: initialMessages,
    transport,
  })
  const nextMessage = chat.next(messages)
  const busy = status === "submitted" || status === "streaming"

  return (
    <div className="flex min-h-72 w-full max-w-sm flex-col gap-4 py-6 text-sm">
      {messages.map((message) => {
        if (message.role === "user") {
          return (
            <Message key={message.id} align="end">
              <MessageContent>
                <Bubble align="end" variant="muted">
                  <BubbleContent>{getMessageText(message)}</BubbleContent>
                </Bubble>
              </MessageContent>
            </Message>
          )
        }

        const live = status === "streaming" && message === messages.at(-1)

        return (
          <Message key={message.id}>
            <MessageContent className="gap-4">
              {message.parts.some((part) => part.type === "dynamic-tool") && (
                <Trace>
                  {message.parts.map((part) =>
                    part.type === "dynamic-tool" ? (
                      part.state === "output-available" ||
                      part.state === "output-error" ? (
                        <TraceCollapsible key={part.toolCallId}>
                          <TraceCollapsibleTrigger>
                            <TraceLine
                              status={
                                part.state === "output-error"
                                  ? "error"
                                  : undefined
                              }
                            >
                              <TraceIcon>
                                <TerminalIcon />
                              </TraceIcon>
                              <TraceTitle>
                                {part.state === "output-error"
                                  ? "Failed to run"
                                  : "Ran"}{" "}
                                {
                                  (
                                    part.input as
                                      { command?: string } | undefined
                                  )?.command
                                }
                              </TraceTitle>
                            </TraceLine>
                          </TraceCollapsibleTrigger>
                          <TraceCollapsibleContent>
                            <CodeBlock size="sm">
                              <CodeBlockContent wrap className="max-h-64">
                                {part.state === "output-error"
                                  ? part.errorText
                                  : (part.output as { stdout: string }).stdout}
                              </CodeBlockContent>
                            </CodeBlock>
                          </TraceCollapsibleContent>
                        </TraceCollapsible>
                      ) : part.state === "output-denied" ? (
                        <TraceLine key={part.toolCallId}>
                          <TraceIcon>
                            <TerminalIcon />
                          </TraceIcon>
                          <TraceTitle>
                            Denied{" "}
                            {
                              (part.input as { command?: string } | undefined)
                                ?.command
                            }
                          </TraceTitle>
                        </TraceLine>
                      ) : (
                        <TraceLine
                          key={part.toolCallId}
                          status={live ? "running" : "error"}
                        >
                          <TraceIcon>
                            <TerminalIcon />
                          </TraceIcon>
                          <TraceTitle>
                            {live ? "Running" : "Failed to run"}{" "}
                            {
                              (part.input as { command?: string } | undefined)
                                ?.command
                            }
                          </TraceTitle>
                        </TraceLine>
                      )
                    ) : null
                  )}
                </Trace>
              )}
              {message.parts.map((part, index) =>
                part.type === "text" ? <p key={index}>{part.text}</p> : null
              )}
            </MessageContent>
          </Message>
        )
      })}
      {!busy && (
        <Button
          variant="outline"
          size="sm"
          className="mt-auto self-start"
          onClick={() =>
            nextMessage
              ? sendMessage(nextMessage)
              : setMessages(initialMessages)
          }
        >
          {nextMessage ? "Send message" : "Reset"}
        </Button>
      )}
    </div>
  )
})

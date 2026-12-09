<script module lang="ts">
	import DownloadIcon from "@lucide/svelte/icons/download";
	import FileCodeIcon from "@lucide/svelte/icons/file-code";
	import WrapTextIcon from "@lucide/svelte/icons/text-wrap";
	import * as CodeBlock from "$lib/components/ui/code-block/index.js";
	import { useHighlightedCode } from "$lib/hooks/use-highlighted-code.svelte.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import TerminalIcon from "@lucide/svelte/icons/terminal";
	import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
	import * as Trace from "$lib/components/ui/trace/index.js";
	import * as Tabs from "$lib/components/ui/tabs/index.js";
	import * as Bubble from "$lib/components/ui/bubble/index.js";
	import * as Message from "$lib/components/ui/message/index.js";
	import RotateCcwIcon from "@lucide/svelte/icons/rotate-ccw";
	import { onDestroy } from "svelte";
	import { Chat } from "@ai-sdk/svelte";
	import { Streamdown } from "svelte-streamdown";
	import MarkdownCodeBlock from "$lib/components/code-block/markdown-code-block.svelte";
	import { createChat, getMessageText } from "$lib/ai-sdk.js";
	import preview from "../../.storybook/preview";

	/** Displays code, terminal output and diffs with an optional header, line numbers and a copy button. */
	const { Story } = preview.meta({
		title: "Components/Code Block",
		component: CodeBlock.Root,
	});
</script>

<script lang="ts">
	const code = `import { convertToModelMessages, streamText } from "ai"
import type { RequestHandler } from "./$types"

export const POST: RequestHandler = async ({ request }) => {
  const { messages } = await request.json()

  const result = streamText({
    model: "anthropic/claude-sonnet-4.5",
    system: "You are a helpful assistant. Answer in one short paragraph.",
    messages: await convertToModelMessages(messages),
  })

  return result.toUIMessageStreamResponse()
}`;

	function download(value: string, filename: string) {
		const url = URL.createObjectURL(new Blob([value], { type: "text/plain" }));
		const link = document.createElement("a");
		link.href = url;
		link.download = filename;
		link.click();
		URL.revokeObjectURL(url);
	}

	let wrap = $state(false);

	const lines = useHighlightedCode(
		() => code,
		() => "ts"
	);

	function downloadActions(value: string, filename: string) {
		const url = URL.createObjectURL(new Blob([value], { type: "text/plain" }));
		const link = document.createElement("a");
		link.href = url;
		link.download = filename;
		link.click();
		URL.revokeObjectURL(url);
	}

	let wrapActions = $state(true);

	const codeStartLine = `  if (!session) {
    redirect("/login")
  }

  const projects = await db.project.findMany({
    where: { ownerId: session.user.id },
    orderBy: { updatedAt: "desc" },
  })

  return <ProjectList projects={projects} />
}`;

	const linesStartLine = useHighlightedCode(
		() => codeStartLine,
		() => "tsx"
	);

	const logs = Array.from(
		{ length: 40 },
		(_, index) =>
			`[${String(index + 1).padStart(2, "0")}] GET /api/chat 200 in ${12 + ((index * 7) % 40)}ms`
	).join("\n");

	const codeShowMore = `"use client"

import * as React from "react"
import { useChat } from "@ai-sdk/react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

export function Chat() {
  const [input, setInput] = React.useState("")
  const { messages, sendMessage, status } = useChat()

  return (
    <div className="flex flex-col gap-4">
      {messages.map((message) => (
        <div key={message.id}>
          {message.parts.map((part, index) =>
            part.type === "text" ? <p key={index}>{part.text}</p> : null
          )}
        </div>
      ))}
      <form
        onSubmit={(event) => {
          event.preventDefault()
          sendMessage({ text: input })
          setInput("")
        }}
      >
        <Input value={input} onChange={(event) => setInput(event.target.value)} />
        <Button disabled={status !== "ready"}>Send</Button>
      </form>
    </div>
  )
}`;

	const id = $props.id();

	let expandedShowMore = $state(false);

	const linesShowMore = useHighlightedCode(
		() => codeShowMore,
		() => "tsx"
	);

	const codeMaxHeight = `"use client"

import * as React from "react"
import { useChat } from "@ai-sdk/react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

export function Chat() {
  const [input, setInput] = React.useState("")
  const { messages, sendMessage, status } = useChat()

  return (
    <div className="flex flex-col gap-4">
      {messages.map((message) => (
        <div key={message.id}>
          {message.parts.map((part, index) =>
            part.type === "text" ? <p key={index}>{part.text}</p> : null
          )}
        </div>
      ))}
      <form
        onSubmit={(event) => {
          event.preventDefault()
          sendMessage({ text: input })
          setInput("")
        }}
      >
        <Input value={input} onChange={(event) => setInput(event.target.value)} />
        <Button disabled={status !== "ready"}>Send</Button>
      </form>
    </div>
  )
}`;

	let expandedMaxHeight = $state(false);

	const linesMaxHeight = useHighlightedCode(
		() => codeMaxHeight,
		() => "tsx"
	);

	const files = [
		{
			id: "route",
			title: "app/api/chat/route.ts",
			language: "ts",
			code: `import { streamText } from "ai"

export async function POST(request: Request) {
  const { messages } = await request.json()
  const result = streamText({ model: "anthropic/claude-sonnet-4.5", messages })

  return result.toUIMessageStreamResponse()
}`,
		},
		{
			id: "chat",
			title: "components/chat.tsx",
			language: "tsx",
			code: `"use client"

import { useChat } from "@ai-sdk/react"

export function Chat() {
  const { messages } = useChat()

  return <MessageList messages={messages} />
}`,
		},
		{
			id: "env",
			title: ".env.local",
			language: "bash",
			code: "AI_GATEWAY_API_KEY=your-api-key",
		},
	];

	const linesTabs = files.map((file) =>
		useHighlightedCode(
			() => file.code,
			() => file.language
		)
	);

	const codeMessage = `import { streamText } from "ai"

export async function POST(request: Request) {
  const { messages } = await request.json()

  const result = streamText({
    model: "anthropic/claude-sonnet-4.5",
    messages,
  })

  return result.toUIMessageStreamResponse()
}`;

	const linesMessage = useHighlightedCode(
		() => codeMessage,
		() => "ts"
	);

	const codeSyntaxHighlighting = `{
  "location": "San Francisco",
  "temperature": 18,
  "unit": "celsius",
  "conditions": ["fog", "wind"]
}`;

	const linesSyntaxHighlighting = useHighlightedCode(
		() => codeSyntaxHighlighting,
		() => "json"
	);

	const samples = [
		{
			language: "css",
			title: "app/globals.css",
			code: `@import "tailwindcss";

:root {
  --radius: 0.625rem;
}`,
		},
		{
			language: "python",
			title: "main.py",
			code: `def greet(name: str) -> str:
    return f"Hello, {name}!"`,
		},
		{
			language: "text",
			title: "notes.txt",
			code: "A language that is not in the list renders as plain text.",
		},
	];

	const linesLanguages = samples.map((sample) =>
		useHighlightedCode(
			() => sample.code,
			() => sample.language
		)
	);

	const output = `$ pnpm test
\x1b[32m✓\x1b[39m src/format.test.ts \x1b[2m(4 tests)\x1b[22m
\x1b[32m✓\x1b[39m src/parse.test.ts \x1b[2m(7 tests)\x1b[22m
\x1b[31m✗\x1b[39m src/stream.test.ts \x1b[2m(3 tests | 1 failed)\x1b[22m

\x1b[31mAssertionError: expected 'hello' to be 'hello world'\x1b[39m

Tests  \x1b[31m1 failed\x1b[39m | \x1b[32m13 passed\x1b[39m (14)`;

	// eslint-disable-next-line no-control-regex
	const plain = output.replace(/\x1b\[[\d;]*m/g, "");

	const linesTerminalOutput = useHighlightedCode(
		() => output,
		() => "ansi"
	);

	const blocks: {
		title?: string;
		language: string;
		code: string;
		lineNumbers?: boolean;
		highlight?: number[];
		diff?: boolean;
	}[] = [
		{
			title: "hooks/use-debounce.ts",
			language: "ts",
			lineNumbers: true,
			code: `export function useDebounce<T>(value: T, delay = 300) {
  const [debounced, setDebounced] = React.useState(value)

  React.useEffect(() => {
    const timeout = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timeout)
  }, [value, delay])

  return debounced
}`,
		},
		{
			language: "bash",
			code: "pnpm dlx shadcn@latest add code-block",
		},
		{
			title: "components/search.tsx",
			language: "tsx",
			lineNumbers: true,
			diff: true,
			code: ` export function Search() {
   const [query, setQuery] = React.useState("")
-  const results = useSearch(query)
+  const debounced = useDebounce(query, 300)
+  const results = useSearch(debounced)

   return <SearchResults results={results} />
 }`,
		},
		{
			title: "app/api/chat/route.ts",
			language: "ts",
			lineNumbers: true,
			highlight: [5, 6, 7, 8],
			code: `import { streamText } from "ai"

export async function POST(request: Request) {
  const { messages } = await request.json()

  const result = streamText({
    model: "anthropic/claude-sonnet-4.5",
    messages,
  })

  return result.toUIMessageStreamResponse()
}`,
		},
		{
			title: ".env.local",
			language: "bash",
			code: "AI_GATEWAY_API_KEY=your-api-key",
		},
	];

	// Where each block starts in the stream.
	const offsets = blocks.map((_, index) =>
		blocks.slice(0, index).reduce((total, block) => total + block.code.length, 0)
	);
	const total = blocks.reduce((sum, block) => sum + block.code.length, 0);

	let length = $state(total);
	let interval: ReturnType<typeof setInterval> | undefined;

	function replay() {
		clearInterval(interval);
		length = 0;
		interval = setInterval(() => {
			length = Math.min(length + 3, total);

			if (length >= total) {
				clearInterval(interval);
			}
		}, 16);
	}

	onDestroy(() => clearInterval(interval));

	const streamed = blocks.map((block, index) => {
		const code = () => block.code.slice(0, Math.max(0, length - offsets[index]));
		const rows = () => code().split("\n");
		// A diff row starts with +, - or a space. The marker is not part of the code.
		const source = () =>
			block.diff
				? rows()
						.map((row) => row.slice(1))
						.join("\n")
				: code();
		const lines = useHighlightedCode(source, () => block.language);

		return {
			get rows() {
				return rows();
			},
			get source() {
				return source();
			},
			get lines() {
				return lines.current;
			},
		};
	});

	function getVariant(block: (typeof blocks)[number], rows: string[], index: number) {
		if (block.diff) {
			if (rows[index]?.startsWith("+")) {
				return "added";
			}

			if (rows[index]?.startsWith("-")) {
				return "removed";
			}

			return "default";
		}

		return block.highlight?.includes(index) ? "highlighted" : "default";
	}

	const response = `Wrap the value in a \`useDebounce\` hook. It returns the latest value once it stops changing for \`delay\` milliseconds.

\`\`\`tsx
export function useDebounce<T>(value: T, delay = 300) {
  const [debounced, setDebounced] = React.useState(value)

  React.useEffect(() => {
    const timeout = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timeout)
  }, [value, delay])

  return debounced
}
\`\`\`

Pass the debounced value to your fetch instead of the raw input.`;

	const script = createChat()
		.user("How do I debounce a search input in React?")
		.assistant(({ writer }) => {
			writer.text(response);
		});

	const transcript = script.get();
	const [question] = script.get(1);
	const transport = script.transport({ delayMs: 30 });

	const chat = new Chat({ messages: transcript, transport });
	const busy = $derived(chat.status === "submitted" || chat.status === "streaming");
</script>

<Story name="Demo" asChild>
	<div class="w-full max-w-lg">
		<CodeBlock.Root>
			<CodeBlock.Header>
				<CodeBlock.Title>
					<FileCodeIcon />
					src/routes/api/chat/+server.ts
				</CodeBlock.Title>
				<CodeBlock.Actions>
					<Button
						variant="ghost"
						size="icon-xs"
						aria-label="Wrap lines"
						aria-pressed={wrap}
						class="aria-pressed:text-foreground"
						onclick={() => (wrap = !wrap)}
					>
						<WrapTextIcon />
					</Button>
					<Button
						variant="ghost"
						size="icon-xs"
						aria-label="Download"
						onclick={() => download(code, "+server.ts")}
					>
						<DownloadIcon />
					</Button>
					<CodeBlock.CopyButton value={code} />
				</CodeBlock.Actions>
			</CodeBlock.Header>
			<CodeBlock.Content {wrap} lineNumbers>
				{#each lines.current as line, index (index)}
					<CodeBlock.Line
						variant={index >= 6 && index <= 10 ? "highlighted" : "default"}
						code={line}
					/>
				{/each}
			</CodeBlock.Content>
		</CodeBlock.Root>
	</div>
</Story>

<!-- Pass a string to the `code` prop of `CodeBlock.Content`. It renders as one text node, so it stays cheap while output streams. -->
<Story name="Basic" asChild>
	<div class="w-full max-w-md">
		<CodeBlock.Root>
			<CodeBlock.Content
				code={`$ pnpm build
> next build

 ✓ Compiled successfully in 4.2s
 ✓ Generating static pages (12/12)

Route (app)                Size  First Load JS
┌ ○ /                    1.9 kB         112 kB
├ ○ /_not-found           993 B         103 kB
└ ƒ /api/chat             141 B         102 kB`}
			/>
		</CodeBlock.Root>
	</div>
</Story>

<!-- `CodeBlock.Header` holds a `CodeBlock.Title` and `CodeBlock.Actions`. `CodeBlock.CopyButton` copies its `value`. -->
<Story name="Header" asChild>
	<div class="w-full max-w-md">
		<CodeBlock.Root>
			<CodeBlock.Header>
				<CodeBlock.Title>
					<TerminalIcon />
					Terminal
				</CodeBlock.Title>
				<CodeBlock.Actions>
					<CodeBlock.CopyButton value="pnpm add ai @ai-sdk/react zod" />
				</CodeBlock.Actions>
			</CodeBlock.Header>
			<CodeBlock.Content
				code={`$ pnpm add ai @ai-sdk/react zod
Packages: +14
Progress: resolved 412, reused 398, downloaded 14, added 14, done
Done in 2.8s using pnpm v10.18.0`}
			/>
		</CodeBlock.Root>
	</div>
</Story>

<!-- `CodeBlock.Actions` holds any number of buttons. For a wrap toggle, keep the state yourself and pass it to `wrap`. -->
<Story name="Actions" asChild>
	<div class="w-full max-w-md">
		<CodeBlock.Root>
			<CodeBlock.Header>
				<CodeBlock.Title>
					<TerminalIcon />
					Terminal
				</CodeBlock.Title>
				<CodeBlock.Actions>
					<Button
						variant="ghost"
						size="icon-xs"
						aria-label="Wrap lines"
						aria-pressed={wrapActions}
						class="aria-pressed:text-foreground"
						onclick={() => (wrapActions = !wrapActions)}
					>
						<WrapTextIcon />
					</Button>
					<Button
						variant="ghost"
						size="icon-xs"
						aria-label="Download"
						onclick={() =>
							downloadActions(
								`$ pnpm lint
apps/web/components/message-list.tsx
  18:22  error  'messages' is possibly 'undefined'. Add a guard before calling map  @typescript-eslint/no-unsafe-call
  42:7   warning  React Hook React.useEffect has a missing dependency: 'scrollToBottom'  react-hooks/exhaustive-deps

✖ 2 problems (1 error, 1 warning)`,
								"lint.log"
							)}
					>
						<DownloadIcon />
					</Button>
					<CodeBlock.CopyButton
						value={`$ pnpm lint
apps/web/components/message-list.tsx
  18:22  error  'messages' is possibly 'undefined'. Add a guard before calling map  @typescript-eslint/no-unsafe-call
  42:7   warning  React Hook React.useEffect has a missing dependency: 'scrollToBottom'  react-hooks/exhaustive-deps

✖ 2 problems (1 error, 1 warning)`}
					/>
				</CodeBlock.Actions>
			</CodeBlock.Header>
			<CodeBlock.Content
				wrap={wrapActions}
				code={`$ pnpm lint
apps/web/components/message-list.tsx
  18:22  error  'messages' is possibly 'undefined'. Add a guard before calling map  @typescript-eslint/no-unsafe-call
  42:7   warning  React Hook React.useEffect has a missing dependency: 'scrollToBottom'  react-hooks/exhaustive-deps

✖ 2 problems (1 error, 1 warning)`}
			/>
		</CodeBlock.Root>
	</div>
</Story>

<!-- Without a header, put `CodeBlock.Actions` directly inside `CodeBlock.Root`. The actions float at the top end and stay hidden until the block is hovered or focused. They always show on touch screens. -->
<Story name="Floating Actions" asChild>
	<div class="w-full max-w-md">
		<CodeBlock.Root>
			<CodeBlock.Actions>
				<CodeBlock.CopyButton
					value={`$ pnpm add ai @ai-sdk/react zod
Progress: resolved 412, reused 398, downloaded 14, added 14, done
dependencies:
+ @ai-sdk/react 3.0.12
+ ai 6.0.12
+ zod 4.1.12
Done in 2.8s using pnpm v10.18.0`}
				/>
			</CodeBlock.Actions>
			<CodeBlock.Content
				code={`$ pnpm add ai @ai-sdk/react zod
Progress: resolved 412, reused 398, downloaded 14, added 14, done
dependencies:
+ @ai-sdk/react 3.0.12
+ ai 6.0.12
+ zod 4.1.12
Done in 2.8s using pnpm v10.18.0`}
			/>
		</CodeBlock.Root>
	</div>
</Story>

<!-- Add `lineNumbers` to `CodeBlock.Content`. A `code` string is split into lines, and the numbers are not copied with a selection. -->
<Story name="Line Numbers" asChild>
	<div class="w-full max-w-md">
		<CodeBlock.Root>
			<CodeBlock.Content
				lineNumbers
				code={`{
  "name": "chat",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build"
  }
}`}
			/>
		</CodeBlock.Root>
	</div>
</Story>

<!-- Set `startLine` to number lines from a given line, for a snippet from the middle of a file. The gutter grows to fit the widest number. -->
<Story name="Start Line" asChild>
	<div class="w-full max-w-md">
		<CodeBlock.Root>
			<CodeBlock.Header>
				<CodeBlock.Title>app/dashboard/page.tsx</CodeBlock.Title>
			</CodeBlock.Header>
			<CodeBlock.Content lineNumbers startLine={995}>
				{#each linesStartLine.current as line, index (index)}
					<CodeBlock.Line code={line} />
				{/each}
			</CodeBlock.Content>
		</CodeBlock.Root>
	</div>
</Story>

<!-- Long lines scroll by default. Add `wrap` to wrap them, which suits tool output and error messages. To let the reader toggle it, see [Actions](#actions). -->
<Story name="Wrap" asChild>
	<div class="flex w-full max-w-md flex-col gap-4">
		<CodeBlock.Root>
			<CodeBlock.Content
				code={`Error: The model "anthropic/claude-sonnet-4.5" returned an error: Request too large. The prompt is 212,431 tokens and the context window is 200,000 tokens. Remove some messages or summarize the conversation and try again.`}
			/>
		</CodeBlock.Root>
		<CodeBlock.Root>
			<CodeBlock.Content
				wrap
				code={`Error: The model "anthropic/claude-sonnet-4.5" returned an error: Request too large. The prompt is 212,431 tokens and the context window is 200,000 tokens. Remove some messages or summarize the conversation and try again.`}
			/>
		</CodeBlock.Root>
	</div>
</Story>

<!-- Render each line as a `CodeBlock.Line` and set `variant="highlighted"` on the lines to call out. -->
<Story name="Highlighted Lines" asChild>
	<div class="w-full max-w-md">
		<CodeBlock.Root>
			<CodeBlock.Content lineNumbers>
				<CodeBlock.Line variant="default">{"export default {"}</CodeBlock.Line>
				<CodeBlock.Line variant="default">{"  experimental: {"}</CodeBlock.Line>
				<CodeBlock.Line variant="highlighted">{"    reactCompiler: true,"}</CodeBlock.Line>
				<CodeBlock.Line variant="highlighted">{"    viewTransition: true,"}</CodeBlock.Line>
				<CodeBlock.Line variant="default">{"  },"}</CodeBlock.Line>
				<CodeBlock.Line variant="default">{"  images: {"}</CodeBlock.Line>
				<CodeBlock.Line variant="default"
					>{'    remotePatterns: [{ hostname: "avatars.githubusercontent.com" }],'}</CodeBlock.Line
				>
				<CodeBlock.Line variant="default">{"  },"}</CodeBlock.Line>
				<CodeBlock.Line variant="default">{"}"}</CodeBlock.Line>
			</CodeBlock.Content>
		</CodeBlock.Root>
	</div>
</Story>

<!-- Set `variant="added"` or `variant="removed"` on a `CodeBlock.Line`. Each one adds a `+` or `−` marker. -->
<Story name="Diff" asChild>
	<div class="w-full max-w-md">
		<CodeBlock.Root>
			<CodeBlock.Header>
				<CodeBlock.Title>components/greeting.tsx</CodeBlock.Title>
				<CodeBlock.Actions>
					<CodeBlock.CopyButton
						value={` export function Greeting({ name }: { name: string }) {
-  return <p>Hello, {name}</p>
+  return <p className="text-sm text-muted-foreground">
+    Hello, {name}!
+  </p>
 }`}
					/>
				</CodeBlock.Actions>
			</CodeBlock.Header>
			<CodeBlock.Content>
				<CodeBlock.Line variant="default"
					>{"export function Greeting({ name }: { name: string }) {"}</CodeBlock.Line
				>
				<CodeBlock.Line variant="removed">{"  return <p>Hello, {name}</p>"}</CodeBlock.Line>
				<CodeBlock.Line variant="added"
					>{'  return <p className="text-sm text-muted-foreground">'}</CodeBlock.Line
				>
				<CodeBlock.Line variant="added">{"    Hello, {name}!"}</CodeBlock.Line>
				<CodeBlock.Line variant="added">{"  </p>"}</CodeBlock.Line>
				<CodeBlock.Line variant="default">{"}"}</CodeBlock.Line>
			</CodeBlock.Content>
		</CodeBlock.Root>
	</div>
</Story>

<!-- Cap the height with a `max-h-*` class on `CodeBlock.Content`. The content scrolls inside the block. -->
<Story name="Height" asChild>
	<div class="w-full max-w-md">
		<CodeBlock.Root>
			<CodeBlock.Header>
				<CodeBlock.Title>Logs</CodeBlock.Title>
				<CodeBlock.Actions>
					<CodeBlock.CopyButton value={logs} />
				</CodeBlock.Actions>
			</CodeBlock.Header>
			<CodeBlock.Content class="max-h-48 scroll-fade-y" code={logs} />
		</CodeBlock.Root>
	</div>
</Story>

<!-- `CodeBlock.Footer` is a slot below the content. For Show More, cap the content while it is collapsed and put a ghost `xs` `Button` in the footer. -->
<Story name="Show More" asChild>
	<div class="w-full max-w-md">
		<CodeBlock.Root>
			<CodeBlock.Header>
				<CodeBlock.Title>components/chat.tsx</CodeBlock.Title>
				<CodeBlock.Actions>
					<CodeBlock.CopyButton value={codeShowMore} />
				</CodeBlock.Actions>
			</CodeBlock.Header>
			<CodeBlock.Content
				{id}
				lineNumbers
				class={expandedShowMore ? undefined : "max-h-64 scroll-fade-y overflow-y-hidden"}
			>
				{#each linesShowMore.current as line, index (index)}
					<CodeBlock.Line code={line} />
				{/each}
			</CodeBlock.Content>
			<CodeBlock.Footer class="justify-center">
				<Button
					variant="ghost"
					size="xs"
					aria-expanded={expandedShowMore}
					aria-controls={id}
					onclick={() => (expandedShowMore = !expandedShowMore)}
				>
					<ChevronDownIcon class="transition-transform in-aria-expanded:rotate-180" />
					{expandedShowMore ? "Show less" : "Show more"}
				</Button>
			</CodeBlock.Footer>
		</CodeBlock.Root>
	</div>
</Story>

<!-- To keep a long block from taking over the page, raise the cap instead of removing it. The expanded content scrolls, and the edges fade as you scroll. -->
<Story name="Max Height" asChild>
	<div class="w-full max-w-md">
		<CodeBlock.Root>
			<CodeBlock.Header>
				<CodeBlock.Title>components/chat.tsx</CodeBlock.Title>
				<CodeBlock.Actions>
					<CodeBlock.CopyButton value={codeMaxHeight} />
				</CodeBlock.Actions>
			</CodeBlock.Header>
			<CodeBlock.Content
				{id}
				lineNumbers
				class={expandedMaxHeight
					? "max-h-96 scroll-fade-y"
					: "max-h-64 scroll-fade-y overflow-y-hidden"}
			>
				{#each linesMaxHeight.current as line, index (index)}
					<CodeBlock.Line code={line} />
				{/each}
			</CodeBlock.Content>
			<CodeBlock.Footer class="justify-center">
				<Button
					variant="ghost"
					size="xs"
					aria-expanded={expandedMaxHeight}
					aria-controls={id}
					onclick={() => (expandedMaxHeight = !expandedMaxHeight)}
				>
					<ChevronDownIcon class="transition-transform in-aria-expanded:rotate-180" />
					{expandedMaxHeight ? "Show less" : "Show more"}
				</Button>
			</CodeBlock.Footer>
		</CodeBlock.Root>
	</div>
</Story>

<!-- Use `size="sm"` for tool and [Trace](#trace) output. It has tighter padding and `text-xs` text. -->
<Story name="Size" asChild>
	<div class="flex w-full max-w-md flex-col gap-4">
		<CodeBlock.Root>
			<CodeBlock.Header>
				<CodeBlock.Title>
					<TerminalIcon />
					Terminal
				</CodeBlock.Title>
				<CodeBlock.Actions>
					<CodeBlock.CopyButton
						value={`$ pnpm add ai @ai-sdk/react zod
Progress: resolved 412, reused 398, downloaded 14, added 14, done
Done in 2.8s using pnpm v10.18.0`}
					/>
				</CodeBlock.Actions>
			</CodeBlock.Header>
			<CodeBlock.Content
				wrap
				code={`$ pnpm add ai @ai-sdk/react zod
Progress: resolved 412, reused 398, downloaded 14, added 14, done
Done in 2.8s using pnpm v10.18.0`}
			/>
		</CodeBlock.Root>
		<CodeBlock.Root size="sm">
			<CodeBlock.Header>
				<CodeBlock.Title>
					<TerminalIcon />
					Terminal
				</CodeBlock.Title>
				<CodeBlock.Actions>
					<CodeBlock.CopyButton
						value={`$ pnpm add ai @ai-sdk/react zod
Progress: resolved 412, reused 398, downloaded 14, added 14, done
Done in 2.8s using pnpm v10.18.0`}
					/>
				</CodeBlock.Actions>
			</CodeBlock.Header>
			<CodeBlock.Content
				wrap
				code={`$ pnpm add ai @ai-sdk/react zod
Progress: resolved 412, reused 398, downloaded 14, added 14, done
Done in 2.8s using pnpm v10.18.0`}
			/>
		</CodeBlock.Root>
	</div>
</Story>

<!-- Use `variant="destructive"` for errors and failed output. -->
<Story name="Destructive" asChild>
	<div class="w-full max-w-md">
		<CodeBlock.Root variant="destructive">
			<CodeBlock.Header>
				<CodeBlock.Title>Error</CodeBlock.Title>
				<CodeBlock.Actions>
					<CodeBlock.CopyButton
						value={`TypeError: Cannot read properties of undefined (reading 'map')
    at MessageList (components/message-list.tsx:18:22)
    at renderWithHooks (react-dom.development.js:16305:18)`}
					/>
				</CodeBlock.Actions>
			</CodeBlock.Header>
			<CodeBlock.Content
				wrap
				code={`TypeError: Cannot read properties of undefined (reading 'map')
    at MessageList (components/message-list.tsx:18:22)
    at renderWithHooks (react-dom.development.js:16305:18)`}
			/>
		</CodeBlock.Root>
	</div>
</Story>

<!-- Put a `CodeBlock.Root` with `size="sm"` in `Trace.CollapsibleContent` for tool and terminal output. Add `wrap` and a `max-h-64` class to `CodeBlock.Content` so long output wraps and scrolls inside the trace. The block sets its own text color, so `Trace.CollapsibleContent` does not mute it. -->
<Story name="Trace" asChild>
	<div class="w-full max-w-md">
		<Trace.Root>
			<Trace.Collapsible open>
				<Trace.CollapsibleTrigger>
					<Trace.Line>
						<Trace.Icon>
							<TerminalIcon />
						</Trace.Icon>
						<Trace.Title>Ran node --version</Trace.Title>
					</Trace.Line>
				</Trace.CollapsibleTrigger>
				<Trace.CollapsibleContent>
					<CodeBlock.Root size="sm">
						<CodeBlock.Content
							wrap
							class="max-h-64"
							code={`$ node --version
v24.18.0`}
						/>
					</CodeBlock.Root>
				</Trace.CollapsibleContent>
			</Trace.Collapsible>
			<Trace.Collapsible open>
				<Trace.CollapsibleTrigger>
					<Trace.Line status="error">
						<Trace.Icon>
							<TerminalIcon />
						</Trace.Icon>
						<Trace.Title>Failed to run pnpm dev</Trace.Title>
					</Trace.Line>
				</Trace.CollapsibleTrigger>
				<Trace.CollapsibleContent>
					<CodeBlock.Root size="sm" variant="destructive">
						<CodeBlock.Content
							wrap
							class="max-h-64"
							code={`$ pnpm dev
Error: listen EADDRINUSE: address already in use :::3000
    at Server.setupListenHandle [as _listen2] (node:net:1908:16)`}
						/>
					</CodeBlock.Root>
				</Trace.CollapsibleContent>
			</Trace.Collapsible>
		</Trace.Root>
	</div>
</Story>

<!-- Show several files with [Tabs](/docs/components/tabs), one `CodeBlock.Root` in each `Tabs.Content`. -->
<Story name="Tabs" asChild>
	<Tabs.Root value="route" class="w-full max-w-md">
		<Tabs.List>
			{#each files as file (file.id)}
				<Tabs.Trigger value={file.id}>{file.title.split("/").at(-1)}</Tabs.Trigger>
			{/each}
		</Tabs.List>
		{#each files as file, fileIndex (file.id)}
			<Tabs.Content value={file.id}>
				<CodeBlock.Root>
					<CodeBlock.Header>
						<CodeBlock.Title>{file.title}</CodeBlock.Title>
						<CodeBlock.Actions>
							<CodeBlock.CopyButton value={file.code} />
						</CodeBlock.Actions>
					</CodeBlock.Header>
					<CodeBlock.Content lineNumbers>
						{#each linesTabs[fileIndex].current as line, index (index)}
							<CodeBlock.Line code={line} />
						{/each}
					</CodeBlock.Content>
				</CodeBlock.Root>
			</Tabs.Content>
		{/each}
	</Tabs.Root>
</Story>

<!-- Put a `CodeBlock.Root` between paragraphs inside a [Message](/docs/components/message). -->
<Story name="Message" asChild>
	<div class="flex w-full max-w-md flex-col gap-4 text-sm">
		<Message.Root align="end">
			<Message.Content>
				<Bubble.Root variant="muted">
					<Bubble.Content>How do I stream a response?</Bubble.Content>
				</Bubble.Root>
			</Message.Content>
		</Message.Root>
		<Message.Root>
			<Message.Content class="gap-3">
				<p>Create a route handler that returns the stream:</p>
				<CodeBlock.Root>
					<CodeBlock.Header>
						<CodeBlock.Title>app/api/chat/route.ts</CodeBlock.Title>
						<CodeBlock.Actions>
							<CodeBlock.CopyButton value={codeMessage} />
						</CodeBlock.Actions>
					</CodeBlock.Header>
					<CodeBlock.Content>
						{#each linesMessage.current as line, index (index)}
							<CodeBlock.Line code={line} />
						{/each}
					</CodeBlock.Content>
				</CodeBlock.Root>
				<p>The client reads it with useChat.</p>
			</Message.Content>
		</Message.Root>
	</div>
</Story>

<!-- `useHighlightedCode` highlights with [Shiki](https://shiki.style). Its `current` property has one entry per line. Pass each one to the `code` prop of a `CodeBlock.Line`. -->
<Story name="Syntax Highlighting" asChild>
	<div class="w-full max-w-md">
		<CodeBlock.Root>
			<CodeBlock.Header>
				<CodeBlock.Title>getWeather output</CodeBlock.Title>
			</CodeBlock.Header>
			<CodeBlock.Content>
				{#each linesSyntaxHighlighting.current as line, index (index)}
					<CodeBlock.Line code={line} />
				{/each}
			</CodeBlock.Content>
		</CodeBlock.Root>
	</div>
</Story>

<!-- Each language loads the first time it is used. Edit the list in `lib/highlighter.ts`. A language that is not in the list renders as plain text. -->
<Story name="Languages" asChild>
	<div class="flex w-full max-w-md flex-col gap-4">
		{#each samples as sample, sampleIndex (sample.language)}
			<CodeBlock.Root>
				<CodeBlock.Header>
					<CodeBlock.Title>{sample.title}</CodeBlock.Title>
				</CodeBlock.Header>
				<CodeBlock.Content>
					{#each linesLanguages[sampleIndex].current as line, index (index)}
						<CodeBlock.Line code={line} />
					{/each}
				</CodeBlock.Content>
			</CodeBlock.Root>
		{/each}
	</div>
</Story>

<!-- Pass `"ansi"` as the language to render the colors in terminal output. Without it, escape codes show as text. -->
<Story name="Terminal Output" asChild>
	<div class="w-full max-w-md">
		<CodeBlock.Root>
			<CodeBlock.Header>
				<CodeBlock.Title>
					<TerminalIcon />
					Terminal
				</CodeBlock.Title>
				<CodeBlock.Actions>
					<CodeBlock.CopyButton value={plain} />
				</CodeBlock.Actions>
			</CodeBlock.Header>
			<CodeBlock.Content wrap>
				{#each linesTerminalOutput.current as line, index (index)}
					<CodeBlock.Line code={line} />
				{/each}
			</CodeBlock.Content>
		</CodeBlock.Root>
	</div>
</Story>

<!-- While the code streams, the hook tokenizes only the new lines, starting where the last line left off. Lines that did not change keep the same tokens, so Svelte skips them. -->
<Story name="Streaming" asChild>
	<div class="flex w-full max-w-md flex-col gap-4">
		{#each blocks as block, blockIndex (block.code)}
			{#if length > offsets[blockIndex]}
				{@const stream = streamed[blockIndex]}
				<CodeBlock.Root>
					{#if block.title}
						<CodeBlock.Header>
							<CodeBlock.Title>{block.title}</CodeBlock.Title>
							<CodeBlock.Actions>
								<CodeBlock.CopyButton
									value={stream.source}
									disabled={length - offsets[blockIndex] < block.code.length}
								/>
							</CodeBlock.Actions>
						</CodeBlock.Header>
					{/if}
					<CodeBlock.Content lineNumbers={block.lineNumbers}>
						{#each stream.lines as line, index (index)}
							<CodeBlock.Line variant={getVariant(block, stream.rows, index)} code={line} />
						{/each}
					</CodeBlock.Content>
				</CodeBlock.Root>
			{/if}
		{/each}
		<Button variant="outline" size="sm" class="self-start" disabled={length < total} onclick={replay}>
			<RotateCcwIcon />
			Replay
		</Button>
	</div>
</Story>

<!-- Render the message with [svelte-streamdown](https://github.com/beynar/svelte-streamdown) and route fenced code to a `CodeBlock` with `components.code`. Inline code goes through the `codespan` snippet, so it stays inline. -->
<Story name="Markdown" asChild>
	<div class="flex min-h-112 w-full max-w-md flex-col gap-4 py-6 text-sm">
		{#each chat.messages as message (message.id)}
			{#if message.role === "user"}
				<Message.Root align="end">
					<Message.Content>
						<Bubble.Root align="end" variant="muted">
							<Bubble.Content>{getMessageText(message)}</Bubble.Content>
						</Bubble.Root>
					</Message.Content>
				</Message.Root>
			{:else}
				<Message.Root>
					<Message.Content>
						<!-- Fenced code renders through `components.code`. Inline code uses the `codespan` snippet. -->
						<Streamdown
							content={getMessageText(message)}
							controls={false}
							components={{ code: MarkdownCodeBlock }}
							class="space-y-4 whitespace-normal [&>*:first-child]:mt-0 [&>*:last-child]:mb-0"
						>
							{#snippet codespan({ children })}
								<code class="rounded-sm bg-muted px-1 py-0.5 font-mono text-[0.9em]"
									>{@render children()}</code
								>
							{/snippet}
						</Streamdown>
					</Message.Content>
				</Message.Root>
			{/if}
		{/each}
		{#if !busy}
			<Button
				variant="outline"
				size="sm"
				class="mt-auto self-start"
				onclick={() => {
					chat.messages = [];
					void chat.sendMessage(question);
				}}
			>
				Replay
			</Button>
		{/if}
	</div>
</Story>

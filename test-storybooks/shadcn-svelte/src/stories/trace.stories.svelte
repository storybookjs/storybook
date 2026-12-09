<script module lang="ts">
	import ArrowUpRightIcon from "@lucide/svelte/icons/arrow-up-right";
	import CircleAlertIcon from "@lucide/svelte/icons/circle-alert";
	import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
	import GlobeIcon from "@lucide/svelte/icons/globe";
	import LoaderCircleIcon from "@lucide/svelte/icons/loader-circle";
	import { Chat } from "@ai-sdk/svelte";
	import { untrack } from "svelte";
	import * as Bubble from "$lib/components/ui/bubble/index.js";
	import * as CodeBlock from "$lib/components/ui/code-block/index.js";
	import * as Message from "$lib/components/ui/message/index.js";
	import * as Trace from "$lib/components/ui/trace/index.js";
	import { createChat, getMessageText } from "$lib/ai-sdk.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import type { UIDataTypes, UIMessage, DynamicToolUIPart } from "ai";
	import GitBranchIcon from "@lucide/svelte/icons/git-branch";
	import CircleIcon from "@lucide/svelte/icons/circle";
	import FilePenIcon from "@lucide/svelte/icons/file-pen";
	import SearchIcon from "@lucide/svelte/icons/search";
	import TerminalIcon from "@lucide/svelte/icons/terminal";
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
	import FileTextIcon from "@lucide/svelte/icons/file-text";
	import * as Dialog from "$lib/components/ui/dialog/index.js";
	import FolderSearchIcon from "@lucide/svelte/icons/folder-search";
	import * as Sheet from "$lib/components/ui/sheet/index.js";
	import { Badge } from "$lib/components/ui/badge/index.js";
	import FilePlusIcon from "@lucide/svelte/icons/file-plus";
	import GitCommitHorizontalIcon from "@lucide/svelte/icons/git-commit-horizontal";
	import BrainIcon from "@lucide/svelte/icons/brain";
	import preview from "../../.storybook/preview";

	/** The building block for reasoning, tool calls, sources and more. */
	const { Story } = preview.meta({
		title: "Components/Trace",
		component: Trace.Root,
	});
</script>

<script lang="ts">
	type ChatMessage = UIMessage<
		unknown,
		UIDataTypes,
		{
			runCommand: {
				input: { command: string };
				output: { stdout: string };
			};
		}
	>;

	type Part = ChatMessage["parts"][number];
	type ToolPart = Extract<Part, { type: "tool-runCommand" }>;
	type SourcePart = Extract<Part, { type: "source-url" }>;

	const script = createChat<ChatMessage>()
		.user("Why does pnpm install fail in CI?")
		.assistant(({ writer }) => {
			writer.reasoning(
				"CI installs with a frozen lockfile, so the install stops when package.json and pnpm-lock.yaml disagree. I should check what the last commit changed, then reproduce the install.",
				{ delayMs: 40 }
			);
			writer
				.tool("runCommand", { input: { command: "pnpm --version" } })
				.sleep(700)
				.output({ stdout: "10.18.0" });
			writer
				.tool("runCommand", {
					input: {
						command: "git diff --stat HEAD~1 -- package.json pnpm-lock.yaml",
					},
				})
				.sleep(900)
				.output({
					stdout: " package.json | 2 +-\n 1 file changed, 1 insertion(+), 1 deletion(-)",
				});
			writer
				.tool("runCommand", {
					input: { command: "pnpm install --frozen-lockfile" },
				})
				.sleep(1200)
				.error(
					'ERR_PNPM_OUTDATED_LOCKFILE  Cannot install with "frozen-lockfile" because pnpm-lock.yaml is not up to date with package.json'
				);
			writer.sourceUrl({
				url: "https://pnpm.io/cli/install#--frozen-lockfile",
				title: "pnpm install | pnpm.io",
			});
			writer.sourceUrl({
				url: "https://pnpm.io/continuous-integration",
				title: "Continuous Integration | pnpm.io",
			});
			writer.sleep(1000);
			writer.text(
				"The last commit bumped a version in package.json without updating pnpm-lock.yaml, so the frozen install fails. Run pnpm install locally and commit the lockfile."
			);
		});

	const transcript = script.get();
	const [question] = script.get(1);
	const transport = script.transport({ delayMs: 20 });

	const chat = new Chat<ChatMessage>({ messages: transcript, transport });
	const busy = $derived(chat.status === "submitted" || chat.status === "streaming");

	// The reader's choice for each thinking row. Until they click, it follows `running`.
	let thinkingOpen = $state<Record<string, boolean>>({});

	let open = $state(false);

	const scriptReasoning = createChat()
		.user("Why is the checkout deploy so slow?")
		.assistant(({ writer }) => {
			writer.reasoning(
				"The build log shows install and compile finish in under a minute. Image optimization takes almost four, and it reruns on every deploy because the cache key includes the commit hash.",
				{ delayMs: 60 }
			);
			writer.sleep(400);
			writer.text(
				"Image optimization is the bottleneck. Key its cache on the lockfile and the image directory instead of the commit hash."
			);
		});

	const initialMessages = scriptReasoning.get(0);
	const transportReasoning = scriptReasoning.transport({ delayMs: 20 });

	const chatReasoning = new Chat({ messages: initialMessages, transport: transportReasoning });
	const nextMessage = $derived(scriptReasoning.next(chatReasoning.messages));
	const busyReasoning = $derived(
		chatReasoning.status === "submitted" || chatReasoning.status === "streaming"
	);

	// The reader's choice for each thinking row. Until they click, it follows `running`.
	let thinkingOpenReasoning = $state<Record<string, boolean>>({});

	function groupParts(parts: UIMessage["parts"]) {
		const runs: { trace: boolean; parts: UIMessage["parts"] }[] = [];

		for (const part of parts) {
			const trace = part.type === "reasoning";

			if (!trace && part.type !== "text") {
				continue;
			}

			const last = runs.at(-1);

			if (last?.trace === trace) {
				last.parts.push(part);
			} else {
				runs.push({ trace, parts: [part] });
			}
		}

		return runs;
	}

	const scriptTool = createChat()
		.user("Which package managers are installed?")
		.assistant(({ writer }) => {
			writer
				.tool("runCommand", {
					dynamic: true,
					input: { command: "node --version" },
				})
				.sleep(900)
				.output({ stdout: "v24.18.0" });
			writer
				.tool("runCommand", {
					dynamic: true,
					input: { command: "npm --version" },
				})
				.sleep(900)
				.output({ stdout: "11.6.2" });
			writer
				.tool("runCommand", {
					dynamic: true,
					input: { command: "pnpm --version" },
				})
				.sleep(900)
				.error("command not found: pnpm");
			writer.text("Node 24 and npm 11 are installed. pnpm is not.");
		});

	const initialMessagesTool = scriptTool.get(0);
	const transportTool = scriptTool.transport({ delayMs: 20 });

	const chatTool = new Chat({ messages: initialMessagesTool, transport: transportTool });
	const nextMessageTool = $derived(scriptTool.next(chatTool.messages));
	const busyTool = $derived(chatTool.status === "submitted" || chatTool.status === "streaming");

	function groupPartsTool(parts: UIMessage["parts"]) {
		const runs: { trace: boolean; parts: UIMessage["parts"] }[] = [];

		for (const part of parts) {
			const trace = part.type === "dynamic-tool";

			if (!trace && part.type !== "text") {
				continue;
			}

			const last = runs.at(-1);

			if (last?.trace === trace) {
				last.parts.push(part);
			} else {
				runs.push({ trace, parts: [part] });
			}
		}

		return runs;
	}
</script>

<Story name="Demo" asChild>
	{#snippet thinkingLine(running: boolean)}
		<Trace.Line status={running ? "running" : undefined}>
			<Trace.Icon>
				{#if running}
					<LoaderCircleIcon class="animate-spin" />
				{:else}
					<CircleCheckIcon />
				{/if}
			</Trace.Icon>
			<Trace.Title>{running ? "Thinking" : "Thought for 5s"}</Trace.Title>
		</Trace.Line>
	{/snippet}

	{#snippet thinkingRow(id: string, text: string, running: boolean)}
		{#if text.length === 0}
			{@render thinkingLine(running)}
		{:else}
			<Trace.Collapsible
				open={thinkingOpen[id] ?? running}
				onOpenChange={(open) => (thinkingOpen[id] = open)}
			>
				<Trace.CollapsibleTrigger>{@render thinkingLine(running)}</Trace.CollapsibleTrigger>
				<Trace.CollapsibleContent class="whitespace-pre-wrap">
					{text}
				</Trace.CollapsibleContent>
			</Trace.Collapsible>
		{/if}
	{/snippet}

	{#snippet toolRow(part: ToolPart, streaming: boolean, defaultOpen?: boolean)}
		{@const command = part.input?.command}
		{#if part.state === "output-available" || part.state === "output-error"}
			{@const failed = part.state === "output-error"}
			<Trace.Collapsible open={defaultOpen}>
				<Trace.CollapsibleTrigger>
					<Trace.Line status={failed ? "error" : undefined}>
						<Trace.Icon>
							{#if failed}
								<CircleAlertIcon />
							{:else}
								<CircleCheckIcon />
							{/if}
						</Trace.Icon>
						<Trace.Title>
							{failed ? "Failed to run" : "Ran"}
							{command}
						</Trace.Title>
					</Trace.Line>
				</Trace.CollapsibleTrigger>
				<Trace.CollapsibleContent>
					{#if failed}
						<CodeBlock.Root size="sm" variant="destructive">
							<CodeBlock.Content wrap class="max-h-64" code={part.errorText} />
						</CodeBlock.Root>
					{:else}
						<CodeBlock.Root size="sm">
							<CodeBlock.Content wrap class="max-h-64" code={part.output.stdout} />
						</CodeBlock.Root>
					{/if}
				</Trace.CollapsibleContent>
			</Trace.Collapsible>
		{:else}
			<Trace.Line status={streaming ? "running" : "error"}>
				<Trace.Icon>
					{#if streaming}
						<LoaderCircleIcon class="animate-spin" />
					{:else}
						<CircleAlertIcon />
					{/if}
				</Trace.Icon>
				<Trace.Title>
					{streaming ? "Running" : "Failed to run"}
					{command}
				</Trace.Title>
			</Trace.Line>
		{/if}
	{/snippet}

	{#snippet sourcesRow(sources: SourcePart[], running: boolean)}
		<Trace.Collapsible>
			<Trace.CollapsibleTrigger>
				<Trace.Line status={running ? "running" : undefined}>
					<Trace.Icon>
						{#if running}
							<LoaderCircleIcon class="animate-spin" />
						{:else}
							<GlobeIcon />
						{/if}
					</Trace.Icon>
					<Trace.Title>
						{running ? "Using" : "Used"}
						{sources.length} sources
					</Trace.Title>
				</Trace.Line>
			</Trace.CollapsibleTrigger>
			<Trace.CollapsibleContent>
				<Trace.Root>
					{#each sources as source (source.sourceId)}
						<a href={source.url} target="_blank" rel="noreferrer">
							<Trace.Line>
								<Trace.Icon>
									<GlobeIcon />
								</Trace.Icon>
								<Trace.Title>
									{source.title ?? new URL(source.url).hostname}
									<span class="sr-only"> (opens in a new tab)</span>
								</Trace.Title>
								<Trace.Icon>
									<ArrowUpRightIcon />
								</Trace.Icon>
							</Trace.Line>
						</a>
					{/each}
				</Trace.Root>
			</Trace.CollapsibleContent>
		</Trace.Collapsible>
	{/snippet}

	<div class="flex min-h-72 w-full max-w-sm flex-col gap-4 py-6 text-sm">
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
				{@const streaming = busy && message === chat.messages.at(-1)}
				{@const rows = message.parts.filter(
					(part) => part.type === "reasoning" || part.type === "tool-runCommand"
				)}
				{@const sources = message.parts.filter((part) => part.type === "source-url")}
				{@const text = getMessageText(message)}
				<Message.Root>
					<Message.Content class="gap-4">
						{#if rows.length + sources.length > 0}
							<Trace.Root>
								{#each rows as part, index (part.type === "tool-runCommand" ? part.toolCallId : index)}
									{#if part.type === "reasoning"}
										{@render thinkingRow(
											`${message.id}-${index}`,
											part.text,
											streaming && part.state === "streaming"
										)}
									{:else if part.type === "tool-runCommand"}
										<!-- Like `defaultOpen`: read once, when the row first renders. -->
										{@render toolRow(
											part,
											streaming,
											untrack(() => index === 2)
										)}
									{/if}
								{/each}
								{#if sources.length > 0}
									{@render sourcesRow(sources, streaming && text.length === 0)}
								{/if}
							</Trace.Root>
						{/if}
						{#if text}
							<p>{text}</p>
						{/if}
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
					thinkingOpen = {};
					chat.messages = [];
					void chat.sendMessage(question);
				}}
			>
				Replay
			</Button>
		{/if}
	</div>
</Story>

<!-- Use a `Trace.Line` on its own for a step with no detail to show. It reads as plain text. -->
<Story name="Trace Line" asChild>
	<Trace.Root class="max-w-sm">
		<Trace.Line>
			<Trace.Icon>
				<GitBranchIcon />
			</Trace.Icon>
			<Trace.Title>Created branch fix/frozen-lockfile</Trace.Title>
		</Trace.Line>
	</Trace.Root>
</Story>

<!-- Set `status` on `Trace.Line` when a step is running, has failed or hasn't started yet. -->
<Story name="Status" asChild>
	<Trace.Root class="max-w-sm">
		<Trace.Line>
			<Trace.Icon>
				<CircleCheckIcon />
			</Trace.Icon>
			<Trace.Title>Ran pnpm install</Trace.Title>
		</Trace.Line>
		<Trace.Line status="error">
			<Trace.Icon>
				<CircleAlertIcon />
			</Trace.Icon>
			<Trace.Title>Failed to run pnpm lint</Trace.Title>
		</Trace.Line>
		<Trace.Line status="running">
			<Trace.Icon>
				<LoaderCircleIcon class="animate-spin" />
			</Trace.Icon>
			<Trace.Title>Running pnpm build</Trace.Title>
		</Trace.Line>
		<Trace.Line status="pending">
			<Trace.Icon>
				<CircleIcon />
			</Trace.Icon>
			<Trace.Title>Run pnpm test</Trace.Title>
		</Trace.Line>
	</Trace.Root>
</Story>

<!-- Put secondary text such as a diff stat, a duration or a count in a `Trace.Description` after the `Trace.Title`. It does not truncate. -->
<Story name="Description" asChild>
	<Trace.Root class="max-w-sm">
		<Trace.Line>
			<Trace.Icon>
				<FilePenIcon />
			</Trace.Icon>
			<Trace.Title>Edited components/settings/notification-preferences-form.tsx</Trace.Title>
			<Trace.Description class="font-mono">+48 −12</Trace.Description>
		</Trace.Line>
		<Trace.Line>
			<Trace.Icon>
				<TerminalIcon />
			</Trace.Icon>
			<Trace.Title>Ran pnpm test</Trace.Title>
			<Trace.Description>14s</Trace.Description>
		</Trace.Line>
		<Trace.Line>
			<Trace.Icon>
				<SearchIcon />
			</Trace.Icon>
			<Trace.Title>Searched for useChat</Trace.Title>
			<Trace.Description>8 results</Trace.Description>
		</Trace.Line>
	</Trace.Root>
</Story>

<!-- Wrap the line in a `Trace.Collapsible` to show more detail when it expands. Put the `Trace.Line` inside `Trace.CollapsibleTrigger` and the detail in `Trace.CollapsibleContent`. -->
<Story name="Collapsible" asChild>
	<div class="w-full max-w-sm">
		<Trace.Collapsible>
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
					<CodeBlock.Content wrap class="max-h-64" code={"$ node --version\nv24.18.0"} />
				</CodeBlock.Root>
			</Trace.CollapsibleContent>
		</Trace.Collapsible>
	</div>
</Story>

<!-- Rows start closed. Bind `open` on `Trace.Collapsible` to start open or to control a row. -->
<Story name="Open State" asChild>
	<div class="flex w-full max-w-sm flex-col items-start gap-4">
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
					<CodeBlock.Content wrap class="max-h-64" code={"$ node --version\nv24.18.0"} />
				</CodeBlock.Root>
			</Trace.CollapsibleContent>
		</Trace.Collapsible>
		<Trace.Collapsible bind:open>
			<Trace.CollapsibleTrigger>
				<Trace.Line>
					<Trace.Icon>
						<TerminalIcon />
					</Trace.Icon>
					<Trace.Title>Ran pnpm --version</Trace.Title>
				</Trace.Line>
			</Trace.CollapsibleTrigger>
			<Trace.CollapsibleContent>
				<CodeBlock.Root size="sm">
					<CodeBlock.Content wrap class="max-h-64" code={"$ pnpm --version\n10.33.4"} />
				</CodeBlock.Root>
			</Trace.CollapsibleContent>
		</Trace.Collapsible>
		<Button variant="outline" size="sm" onclick={() => (open = !open)}>
			{open ? "Hide" : "Show"} the pnpm output
		</Button>
	</div>
</Story>

<!-- Wrap the `Trace.Line` in an anchor. For a new tab, use an arrow-up-right icon and sr-only "(opens in a new tab)". -->
<Story name="Link" asChild>
	<Trace.Root class="max-w-sm">
		<a href="#link">
			<Trace.Line>
				<Trace.Icon>
					<FileTextIcon />
				</Trace.Icon>
				<Trace.Title>Read apps/v4/lib/docs.ts</Trace.Title>
				<Trace.Icon>
					<ChevronRightIcon />
				</Trace.Icon>
			</Trace.Line>
		</a>
		<a href="https://docs.astro.build/en/install-and-setup/" target="_blank" rel="noreferrer">
			<Trace.Line>
				<Trace.Icon>
					<GlobeIcon />
				</Trace.Icon>
				<Trace.Title>
					Install Astro | docs.astro.build
					<span class="sr-only"> (opens in a new tab)</span>
				</Trace.Title>
				<Trace.Icon>
					<ArrowUpRightIcon />
				</Trace.Icon>
			</Trace.Line>
		</a>
	</Trace.Root>
</Story>

<!-- Wrap the `Trace.Line` in the dialog's trigger. The dialog owns its open state, Escape and focus return. -->
<Story name="Dialog" asChild>
	<Trace.Root class="max-w-sm">
		<Dialog.Root>
			<Dialog.Trigger>
				<Trace.Line>
					<Trace.Icon>
						<GlobeIcon />
					</Trace.Icon>
					<Trace.Title>Searched the web for cache keys</Trace.Title>
					<Trace.Icon>
						<ChevronRightIcon />
					</Trace.Icon>
				</Trace.Line>
			</Dialog.Trigger>
			<Dialog.Content>
				<Dialog.Header>
					<Dialog.Title>Searched the web for cache keys</Dialog.Title>
					<Dialog.Description>Three results were used in the response.</Dialog.Description>
				</Dialog.Header>
				<Trace.Root>
					<a href="https://nextjs.org/docs/app/guides/caching" target="_blank" rel="noreferrer">
						<Trace.Line>
							<Trace.Icon>
								<GlobeIcon />
							</Trace.Icon>
							<Trace.Title>
								Caching build outputs
								<span class="sr-only"> (opens in a new tab)</span>
							</Trace.Title>
							<Trace.Icon>
								<ArrowUpRightIcon />
							</Trace.Icon>
						</Trace.Line>
					</a>
					<a
						href="https://nextjs.org/docs/app/api-reference/components/image"
						target="_blank"
						rel="noreferrer"
					>
						<Trace.Line>
							<Trace.Icon>
								<GlobeIcon />
							</Trace.Icon>
							<Trace.Title>
								Image optimization reference
								<span class="sr-only"> (opens in a new tab)</span>
							</Trace.Title>
							<Trace.Icon>
								<ArrowUpRightIcon />
							</Trace.Icon>
						</Trace.Line>
					</a>
					<a href="https://vercel.com/docs/deploy-hooks" target="_blank" rel="noreferrer">
						<Trace.Line>
							<Trace.Icon>
								<GlobeIcon />
							</Trace.Icon>
							<Trace.Title>
								Deploy hooks and cache keys
								<span class="sr-only"> (opens in a new tab)</span>
							</Trace.Title>
							<Trace.Icon>
								<ArrowUpRightIcon />
							</Trace.Icon>
						</Trace.Line>
					</a>
				</Trace.Root>
			</Dialog.Content>
		</Dialog.Root>
	</Trace.Root>
</Story>

<!-- The same shape as the dialog. Drawer and Popover work the same way. -->
<Story name="Sheet" asChild>
	<Trace.Root class="max-w-sm">
		<Sheet.Root>
			<Sheet.Trigger>
				<Trace.Line>
					<Trace.Icon>
						<FolderSearchIcon />
					</Trace.Icon>
					<Trace.Title>Explored 4 files</Trace.Title>
					<Trace.Icon>
						<ChevronRightIcon />
					</Trace.Icon>
				</Trace.Line>
			</Sheet.Trigger>
			<Sheet.Content>
				<Sheet.Header>
					<Sheet.Title>Explored 4 files</Sheet.Title>
					<Sheet.Description>Files read while preparing the response.</Sheet.Description>
				</Sheet.Header>
				<ul class="flex flex-col gap-2 px-6 font-mono text-xs">
					<li>apps/v4/lib/docs.ts</li>
					<li>apps/v4/lib/components.ts</li>
					<li>apps/v4/next.config.mjs</li>
					<li>apps/v4/package.json</li>
				</ul>
			</Sheet.Content>
		</Sheet.Root>
	</Trace.Root>
</Story>

<!-- Put rows that sit next to each other in a `Trace.Root`. It also styles any trigger or link that wraps a `Trace.Line`. -->
<Story name="Group" asChild>
	<Trace.Root class="max-w-sm">
		<Trace.Line>
			<Trace.Icon>
				<SearchIcon />
			</Trace.Icon>
			<Trace.Title>Searched for minimumReleaseAge</Trace.Title>
		</Trace.Line>
		<Trace.Line>
			<Trace.Icon>
				<FileTextIcon />
			</Trace.Icon>
			<Trace.Title>Read pnpm-workspace.yaml</Trace.Title>
		</Trace.Line>
		<Trace.Line>
			<Trace.Icon>
				<TerminalIcon />
			</Trace.Icon>
			<Trace.Title>Ran pnpm install</Trace.Title>
		</Trace.Line>
	</Trace.Root>
</Story>

<!-- A collapsible row whose detail is a `Trace.Root` of link rows. -->
<Story name="Sources" asChild>
	<div class="w-full max-w-sm">
		<Trace.Collapsible open>
			<Trace.CollapsibleTrigger>
				<Trace.Line>
					<Trace.Icon>
						<GlobeIcon />
					</Trace.Icon>
					<Trace.Title>Used 3 sources</Trace.Title>
				</Trace.Line>
			</Trace.CollapsibleTrigger>
			<Trace.CollapsibleContent>
				<Trace.Root>
					<a href="https://docs.astro.build/en/install-and-setup/" target="_blank" rel="noreferrer">
						<Trace.Line>
							<Trace.Icon>
								<GlobeIcon />
							</Trace.Icon>
							<Trace.Title>
								Install Astro | docs.astro.build
								<span class="sr-only"> (opens in a new tab)</span>
							</Trace.Title>
							<Trace.Icon>
								<ArrowUpRightIcon />
							</Trace.Icon>
						</Trace.Line>
					</a>
					<a href="https://www.npmjs.com/package/create-astro" target="_blank" rel="noreferrer">
						<Trace.Line>
							<Trace.Icon>
								<GlobeIcon />
							</Trace.Icon>
							<Trace.Title>
								create-astro | npmjs.com
								<span class="sr-only"> (opens in a new tab)</span>
							</Trace.Title>
							<Trace.Icon>
								<ArrowUpRightIcon />
							</Trace.Icon>
						</Trace.Line>
					</a>
					<a href="https://pnpm.io/settings#minimumreleaseage" target="_blank" rel="noreferrer">
						<Trace.Line>
							<Trace.Icon>
								<GlobeIcon />
							</Trace.Icon>
							<Trace.Title>
								Settings: minimumReleaseAge | pnpm.io
								<span class="sr-only"> (opens in a new tab)</span>
							</Trace.Title>
							<Trace.Icon>
								<ArrowUpRightIcon />
							</Trace.Icon>
						</Trace.Line>
					</a>
				</Trace.Root>
			</Trace.CollapsibleContent>
		</Trace.Collapsible>
	</div>
</Story>

<!-- A chain of thought is a collapsible row with step rows inside. Set the parent's status and title from its children. -->
<Story name="Chain of Thought" asChild>
	<div class="w-full max-w-sm">
		<Trace.Collapsible open>
			<Trace.CollapsibleTrigger>
				<Trace.Line status="running">
					<Trace.Title>Looking into the slow deploy</Trace.Title>
				</Trace.Line>
			</Trace.CollapsibleTrigger>
			<Trace.CollapsibleContent>
				<Trace.Root>
					<Trace.Collapsible>
						<Trace.CollapsibleTrigger>
							<Trace.Line>
								<Trace.Icon>
									<SearchIcon />
								</Trace.Icon>
								<Trace.Title>Searched for the checkout build log</Trace.Title>
							</Trace.Line>
						</Trace.CollapsibleTrigger>
						<Trace.CollapsibleContent class="flex flex-wrap gap-1.5">
							<Badge variant="secondary">vercel.com</Badge>
							<Badge variant="secondary">github.com</Badge>
						</Trace.CollapsibleContent>
					</Trace.Collapsible>
					<a href="#steps">
						<Trace.Line>
							<Trace.Icon>
								<FileTextIcon />
							</Trace.Icon>
							<Trace.Title>Read the last twelve deploys</Trace.Title>
							<Trace.Icon>
								<ChevronRightIcon />
							</Trace.Icon>
						</Trace.Line>
					</a>
					<Trace.Collapsible>
						<Trace.CollapsibleTrigger>
							<Trace.Line status="running">
								<Trace.Icon>
									<SearchIcon />
								</Trace.Icon>
								<Trace.Title>Searching for the cache key</Trace.Title>
							</Trace.Line>
						</Trace.CollapsibleTrigger>
						<Trace.CollapsibleContent>
							<CodeBlock.Root size="sm">
								<CodeBlock.Content wrap class="max-h-64" code="cache key image optimization" />
							</CodeBlock.Root>
						</Trace.CollapsibleContent>
					</Trace.Collapsible>
				</Trace.Root>
			</Trace.CollapsibleContent>
		</Trace.Collapsible>
	</div>
</Story>

<!-- A commit is a collapsible row with a line for each changed file. Say what changed in the title, Added, Edited or Deleted, and put the line counts in the description. Each file opens its diff in a [Sheet](#sheet). -->
<Story name="Commit" asChild>
	<Trace.Root class="max-w-sm">
		<Trace.Collapsible open>
			<Trace.CollapsibleTrigger>
				<Trace.Line>
					<Trace.Icon>
						<GitCommitHorizontalIcon />
					</Trace.Icon>
					<Trace.Title>Committed a1b2c3: Fix the login redirect</Trace.Title>
				</Trace.Line>
			</Trace.CollapsibleTrigger>
			<Trace.CollapsibleContent>
				<Trace.Root>
					<Sheet.Root>
						<Sheet.Trigger>
							<Trace.Line>
								<Trace.Icon>
									<FilePenIcon />
								</Trace.Icon>
								<Trace.Title>Edited app/login/page.tsx</Trace.Title>
								<Trace.Description class="font-mono">+2 −2</Trace.Description>
								<Trace.Icon>
									<ChevronRightIcon />
								</Trace.Icon>
							</Trace.Line>
						</Sheet.Trigger>
						<Sheet.Content>
							<Sheet.Header>
								<Sheet.Title class="font-mono">app/login/page.tsx</Sheet.Title>
								<Sheet.Description>2 additions, 2 deletions</Sheet.Description>
							</Sheet.Header>
							<CodeBlock.Root class="mx-6 mb-6 w-auto">
								<CodeBlock.Content>
									<CodeBlock.Line class="text-muted-foreground"
										>{"@@ -14,7 +14,7 @@ export default async function LoginPage({"}</CodeBlock.Line
									>
									<CodeBlock.Line variant="default">{"  searchParams,"}</CodeBlock.Line>
									<CodeBlock.Line variant="default">{"}) {"}</CodeBlock.Line>
									<CodeBlock.Line variant="default"
										>{"  const { next } = await searchParams"}</CodeBlock.Line
									>
									<CodeBlock.Line variant="removed">{"  const redirectTo ="}</CodeBlock.Line>
									<CodeBlock.Line variant="removed"
										>{'    next && next.startsWith("/") ? next : "/"'}</CodeBlock.Line
									>
									<CodeBlock.Line variant="added"
										>{"  const redirectTo = safeRedirect(next)"}</CodeBlock.Line
									>
									<CodeBlock.Line variant="added">{""}</CodeBlock.Line>
									<CodeBlock.Line variant="default"
										>{"  return <LoginForm redirectTo={redirectTo} />"}</CodeBlock.Line
									>
									<CodeBlock.Line variant="default">{"}"}</CodeBlock.Line>
								</CodeBlock.Content>
							</CodeBlock.Root>
						</Sheet.Content>
					</Sheet.Root>
					<Sheet.Root>
						<Sheet.Trigger>
							<Trace.Line>
								<Trace.Icon>
									<FilePlusIcon />
								</Trace.Icon>
								<Trace.Title>Added lib/auth/redirect.ts</Trace.Title>
								<Trace.Description class="font-mono">+7 −0</Trace.Description>
								<Trace.Icon>
									<ChevronRightIcon />
								</Trace.Icon>
							</Trace.Line>
						</Sheet.Trigger>
						<Sheet.Content>
							<Sheet.Header>
								<Sheet.Title class="font-mono">lib/auth/redirect.ts</Sheet.Title>
								<Sheet.Description>7 additions, 0 deletions</Sheet.Description>
							</Sheet.Header>
							<CodeBlock.Root class="mx-6 mb-6 w-auto">
								<CodeBlock.Content>
									<CodeBlock.Line class="text-muted-foreground">{"@@ -0,0 +1,7 @@"}</CodeBlock.Line>
									<CodeBlock.Line variant="added"
										>{"export function safeRedirect(next: string | undefined) {"}</CodeBlock.Line
									>
									<CodeBlock.Line variant="added"
										>{'  if (!next || !next.startsWith("/") || next.startsWith("//")) {'}</CodeBlock.Line
									>
									<CodeBlock.Line variant="added">{'    return "/"'}</CodeBlock.Line>
									<CodeBlock.Line variant="added">{"  }"}</CodeBlock.Line>
									<CodeBlock.Line variant="added">{""}</CodeBlock.Line>
									<CodeBlock.Line variant="added">{"  return next"}</CodeBlock.Line>
									<CodeBlock.Line variant="added">{"}"}</CodeBlock.Line>
								</CodeBlock.Content>
							</CodeBlock.Root>
						</Sheet.Content>
					</Sheet.Root>
				</Trace.Root>
			</Trace.CollapsibleContent>
		</Trace.Collapsible>
	</Trace.Root>
</Story>

<!-- Three levels: the turn, a summary, and the rows. Text between steps sits between two `Trace.Root` lists. -->
<Story name="Whole Turn" asChild>
	<div class="w-full max-w-sm">
		<Trace.Collapsible open>
			<Trace.CollapsibleTrigger>
				<Trace.Line status="error">
					<Trace.Title>Worked for 2m 4s, 1 command failed</Trace.Title>
				</Trace.Line>
			</Trace.CollapsibleTrigger>
			<Trace.CollapsibleContent class="flex flex-col gap-2">
				<Trace.Root>
					<Trace.Collapsible>
						<Trace.CollapsibleTrigger>
							<Trace.Line>
								<Trace.Icon>
									<BrainIcon />
								</Trace.Icon>
								<Trace.Title>Thought</Trace.Title>
								<Trace.Description>12s</Trace.Description>
							</Trace.Line>
						</Trace.CollapsibleTrigger>
						<Trace.CollapsibleContent class="whitespace-pre-wrap">
							I should check which package managers are installed before I scaffold anything.
						</Trace.CollapsibleContent>
					</Trace.Collapsible>
					<Trace.Collapsible open>
						<Trace.CollapsibleTrigger>
							<Trace.Line status="error">
								<Trace.Icon>
									<TerminalIcon />
								</Trace.Icon>
								<Trace.Title>Ran 2 commands, 1 failed</Trace.Title>
							</Trace.Line>
						</Trace.CollapsibleTrigger>
						<Trace.CollapsibleContent>
							<Trace.Root>
								<Trace.Line>
									<Trace.Icon>
										<TerminalIcon />
									</Trace.Icon>
									<Trace.Title>Ran node --version</Trace.Title>
								</Trace.Line>
								<Trace.Collapsible>
									<Trace.CollapsibleTrigger>
										<Trace.Line status="error">
											<Trace.Icon>
												<TerminalIcon />
											</Trace.Icon>
											<Trace.Title>Failed to run pnpm --version</Trace.Title>
										</Trace.Line>
									</Trace.CollapsibleTrigger>
									<Trace.CollapsibleContent>
										<CodeBlock.Root size="sm" variant="destructive">
											<CodeBlock.Content wrap class="max-h-64" code="command not found: pnpm" />
										</CodeBlock.Root>
									</Trace.CollapsibleContent>
								</Trace.Collapsible>
							</Trace.Root>
						</Trace.CollapsibleContent>
					</Trace.Collapsible>
				</Trace.Root>
				<p>Node is installed and pnpm is not. Reading the docs config.</p>
				<Trace.Root>
					<a href="#turn">
						<Trace.Line>
							<Trace.Icon>
								<FileTextIcon />
							</Trace.Icon>
							<Trace.Title>Read apps/v4/lib/docs.ts</Trace.Title>
							<Trace.Icon>
								<ChevronRightIcon />
							</Trace.Icon>
						</Trace.Line>
					</a>
				</Trace.Root>
			</Trace.CollapsibleContent>
		</Trace.Collapsible>
	</div>
</Story>

<!-- Render a `reasoning` part from the AI SDK. The row is a `Trace.Line` until the first text arrives. See [Open State](#open-state). -->
<Story name="Reasoning" asChild>
	{#snippet thinkingLine(running: boolean)}
		<Trace.Line status={running ? "running" : undefined}>
			<Trace.Icon>
				<BrainIcon />
			</Trace.Icon>
			<Trace.Title>{running ? "Thinking" : "Thought"}</Trace.Title>
		</Trace.Line>
	{/snippet}

	{#snippet thinkingTrace(id: string, text: string, running: boolean)}
		{#if text.length === 0}
			{@render thinkingLine(running)}
		{:else}
			<Trace.Collapsible
				open={thinkingOpenReasoning[id] ?? running}
				onOpenChange={(open) => (thinkingOpenReasoning[id] = open)}
			>
				<Trace.CollapsibleTrigger>{@render thinkingLine(running)}</Trace.CollapsibleTrigger>
				<Trace.CollapsibleContent class="whitespace-pre-wrap">
					{text}
				</Trace.CollapsibleContent>
			</Trace.Collapsible>
		{/if}
	{/snippet}

	<div class="flex min-h-72 w-full max-w-sm flex-col gap-4 py-6 text-sm">
		{#each chatReasoning.messages as message (message.id)}
			{#if message.role === "user"}
				<Message.Root align="end">
					<Message.Content>
						<Bubble.Root align="end" variant="muted">
							<Bubble.Content>{getMessageText(message)}</Bubble.Content>
						</Bubble.Root>
					</Message.Content>
				</Message.Root>
			{:else}
				{@const live =
					chatReasoning.status === "streaming" && message === chatReasoning.messages.at(-1)}
				<Message.Root>
					<Message.Content class="gap-4">
						{#each groupParts(message.parts) as run, runIndex (runIndex)}
							{#if run.trace}
								<Trace.Root>
									{#each run.parts as part, index (index)}
										{#if part.type === "reasoning"}
											{@render thinkingTrace(
												`${message.id}-${runIndex}-${index}`,
												part.text,
												live && part.state === "streaming"
											)}
										{/if}
									{/each}
								</Trace.Root>
							{:else}
								{#each run.parts as part, index (`${runIndex}-${index}`)}
									{#if part.type === "text"}
										<p>{part.text}</p>
									{/if}
								{/each}
							{/if}
						{/each}
					</Message.Content>
				</Message.Root>
			{/if}
		{/each}
		{#if !busyReasoning}
			<Button
				variant="outline"
				size="sm"
				class="mt-auto self-start"
				onclick={() => {
					if (nextMessage) {
						void chatReasoning.sendMessage(nextMessage);
					} else {
						thinkingOpenReasoning = {};
						chatReasoning.messages = initialMessages;
					}
				}}
			>
				{nextMessage ? "Send message" : "Reset"}
			</Button>
		{/if}
	</div>
</Story>

<!-- Render tool parts from the AI SDK. Map the tool part as in [Tool](/docs/ai-elements/tool#states). -->
<Story name="Tool" asChild>
	{#snippet toolTrace(part: DynamicToolUIPart, live: boolean)}
		{@const command = (part.input as { command?: string } | undefined)?.command}
		{#if part.state === "output-available" || part.state === "output-error"}
			{@const failed = part.state === "output-error"}
			<Trace.Collapsible>
				<Trace.CollapsibleTrigger>
					<Trace.Line status={failed ? "error" : undefined}>
						<Trace.Icon>
							<TerminalIcon />
						</Trace.Icon>
						<Trace.Title>
							{failed ? "Failed to run" : "Ran"}
							{command}
						</Trace.Title>
					</Trace.Line>
				</Trace.CollapsibleTrigger>
				<Trace.CollapsibleContent>
					<CodeBlock.Root size="sm">
						<CodeBlock.Content
							wrap
							class="max-h-64"
							code={failed ? part.errorText : (part.output as { stdout: string }).stdout}
						/>
					</CodeBlock.Root>
				</Trace.CollapsibleContent>
			</Trace.Collapsible>
		{:else if part.state === "output-denied"}
			<Trace.Line>
				<Trace.Icon>
					<TerminalIcon />
				</Trace.Icon>
				<Trace.Title>Denied {command}</Trace.Title>
			</Trace.Line>
		{:else}
			<Trace.Line status={live ? "running" : "error"}>
				<Trace.Icon>
					<TerminalIcon />
				</Trace.Icon>
				<Trace.Title>
					{live ? "Running" : "Failed to run"}
					{command}
				</Trace.Title>
			</Trace.Line>
		{/if}
	{/snippet}

	<div class="flex min-h-72 w-full max-w-sm flex-col gap-4 py-6 text-sm">
		{#each chatTool.messages as message (message.id)}
			{#if message.role === "user"}
				<Message.Root align="end">
					<Message.Content>
						<Bubble.Root align="end" variant="muted">
							<Bubble.Content>{getMessageText(message)}</Bubble.Content>
						</Bubble.Root>
					</Message.Content>
				</Message.Root>
			{:else}
				{@const live = chatTool.status === "streaming" && message === chatTool.messages.at(-1)}
				<Message.Root>
					<Message.Content class="gap-4">
						{#each groupPartsTool(message.parts) as run, runIndex (runIndex)}
							{#if run.trace}
								<Trace.Root>
									{#each run.parts as part, index (part.type === "dynamic-tool" ? part.toolCallId : index)}
										{#if part.type === "dynamic-tool"}
											{@render toolTrace(part, live)}
										{/if}
									{/each}
								</Trace.Root>
							{:else}
								{#each run.parts as part, index (`${runIndex}-${index}`)}
									{#if part.type === "text"}
										<p>{part.text}</p>
									{/if}
								{/each}
							{/if}
						{/each}
					</Message.Content>
				</Message.Root>
			{/if}
		{/each}
		{#if !busyTool}
			<Button
				variant="outline"
				size="sm"
				class="mt-auto self-start"
				onclick={() => {
					if (nextMessageTool) {
						void chatTool.sendMessage(nextMessageTool);
					} else {
						chatTool.messages = initialMessagesTool;
					}
				}}
			>
				{nextMessageTool ? "Send message" : "Reset"}
			</Button>
		{/if}
	</div>
</Story>

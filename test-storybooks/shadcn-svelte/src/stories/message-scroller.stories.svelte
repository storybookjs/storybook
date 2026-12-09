<script module lang="ts">
	import ArrowUpIcon from "@lucide/svelte/icons/arrow-up";
	import GlobeIcon from "@lucide/svelte/icons/globe";
	import ImageIcon from "@lucide/svelte/icons/image";
	import MessageCircleDashedIcon from "@lucide/svelte/icons/message-circle-dashed";
	import PaperclipIcon from "@lucide/svelte/icons/paperclip";
	import PlusIcon from "@lucide/svelte/icons/plus";
	import RotateCwIcon from "@lucide/svelte/icons/rotate-cw";
	import TelescopeIcon from "@lucide/svelte/icons/telescope";
	import { Chat } from "@ai-sdk/svelte";
	import * as Card from "$lib/components/ui/card/index.js";
	import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
	import * as Empty from "$lib/components/ui/empty/index.js";
	import * as InputGroup from "$lib/components/ui/input-group/index.js";
	import * as MessageScroller from "$lib/components/ui/message-scroller/index.js";
	import * as Tooltip from "$lib/components/ui/tooltip/index.js";
	import MessageAnimated from "$lib/components/message-animated.svelte";
	import { createChat, getMessageText } from "$lib/ai-sdk.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import * as ToggleGroup from "$lib/components/ui/toggle-group/index.js";
	import * as Bubble from "$lib/components/ui/bubble/index.js";
	import * as Marker from "$lib/components/ui/marker/index.js";
	import * as Message from "$lib/components/ui/message/index.js";
	import { Slider } from "$lib/components/ui/slider/index.js";
	import * as Tabs from "$lib/components/ui/tabs/index.js";
	import OpeningPositionScroller from "$lib/components/message-scroller/opening-position-scroller.svelte";
	import { toast } from "svelte-sonner";
	import * as Select from "$lib/components/ui/select/index.js";
	import { MESSAGE_ANIMATIONS, type MessageAnimationId } from "$lib/message-animations.js";
	import CommandsMenu from "$lib/components/message-scroller/commands-menu.svelte";
	import VisibilityOutline from "$lib/components/message-scroller/visibility-outline.svelte";
	import ScrollStateFooter from "$lib/components/message-scroller/scrollable-footer.svelte";
	import preview from "../../.storybook/preview";

	/** A chat scroll container that anchors turns, opens saved transcripts, follows streamed responses, loads history without jumping, and jumps to any message. */
	const { Story } = preview.meta({
		title: "Components/Message Scroller",
		component: MessageScroller.Root,
	});
</script>

<script lang="ts">
	const script = createChat()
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
		);
	const initialMessages = script.get(0);
	const transport = script.transport({ delayMs: 20 });
	const chat = new Chat({ messages: initialMessages, transport });
	const nextMessage = $derived(script.next(chat.messages));
	const isBusy = $derived(chat.status === "submitted" || chat.status === "streaming");

	function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (!nextMessage || isBusy) {
			return;
		}
		void chat.sendMessage(nextMessage);
	}

	type AnchorRole = "user" | "assistant";

	type ChatMessage = {
		id: string;
		role: AnchorRole;
		text: string;
	};

	const scriptedMessages: ChatMessage[] = [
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
	];

	let anchorRole = $state<AnchorRole>("user");
	let messages = $state<ChatMessage[]>([]);
	let messageIndex = $state(0);
	const nextMessageAnchoringTurns = $derived(scriptedMessages[messageIndex]);

	function handleAnchorChange(value: string) {
		if (value === "user" || value === "assistant") {
			anchorRole = value;
			messages = [];
			messageIndex = 0;
		}
	}

	function sendNextMessage() {
		if (!nextMessageAnchoringTurns) {
			return;
		}

		messages = [...messages, nextMessageAnchoringTurns];
		messageIndex += 1;
	}

	type GroupChatItem =
		| {
				id: string;
				type: "event";
				text: string;
				scrollAnchor?: boolean;
		  }
		| {
				id: string;
				type: "message";
				sender: string;
				role: "assistant" | "participant";
				text: string;
				scrollAnchor?: boolean;
		  };

	const initialItems: GroupChatItem[] = [
		{
			id: "group-1",
			type: "message",
			sender: "Grace",
			role: "participant",
			text: "@mary, the astrophage line keeps matching Venus energy output. Can you check my math?",
		},
		{
			id: "group-2",
			type: "message",
			sender: "Mary (Agent)",
			role: "assistant",
			text: "Yes. Confirmed. The curve points to a microorganism harvesting stellar energy and breeding near carbon dioxide. If @rocky agrees, this is the clue we need.",
		},
		{
			id: "group-3",
			type: "message",
			sender: "Grace",
			role: "participant",
			text: "ping @rocky",
			scrollAnchor: true,
		},
	];

	const rockyMarker: GroupChatItem = {
		id: "group-4",
		type: "event",
		text: "Rocky has joined the chat",
		scrollAnchor: true,
	};

	const rockyMessage: GroupChatItem = {
		id: "group-5",
		type: "message",
		sender: "Rocky",
		role: "participant",
		text: "Amaze. Astrophage eats light, makes heat, goes to carbon dioxide. Rocky has fuel model. Grace is smart.",
	};

	let demoKey = $state(0);
	let rockyTurn = $state<"idle" | "marker" | "message">("idle");
	const items = $derived(
		rockyTurn === "message"
			? [...initialItems, rockyMarker, rockyMessage]
			: rockyTurn === "marker"
				? [...initialItems, rockyMarker]
				: initialItems
	);
	const buttonLabel = $derived(rockyTurn === "idle" ? "Add Rocky" : "Send Message as Rocky");
	const isComplete = $derived(rockyTurn === "message");

	const DEFAULT_PEEK = 64;

	const scriptKeepingContextVisible = createChat()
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
		);
	const initialMessagesKeepingContextVisible = scriptKeepingContextVisible.get(2);
	const transportKeepingContextVisible = scriptKeepingContextVisible.transport({ delayMs: 35 });
	const chatKeepingContextVisible = new Chat({
		messages: initialMessagesKeepingContextVisible,
		transport: transportKeepingContextVisible,
	});
	const nextMessageKeepingContextVisible = $derived(
		scriptKeepingContextVisible.next(chatKeepingContextVisible.messages)
	);
	const isBusyKeepingContextVisible = $derived(
		chatKeepingContextVisible.status === "submitted" ||
			chatKeepingContextVisible.status === "streaming"
	);

	let demoKeyKeepingContextVisible = $state(0);
	let peek = $state(DEFAULT_PEEK);

	function handleSubmitKeepingContextVisible(event: SubmitEvent) {
		event.preventDefault();
		if (!nextMessageKeepingContextVisible || isBusyKeepingContextVisible) {
			return;
		}
		void chatKeepingContextVisible.sendMessage(nextMessageKeepingContextVisible);
	}

	function reset() {
		chatKeepingContextVisible.messages = initialMessagesKeepingContextVisible;
		peek = DEFAULT_PEEK;
		demoKeyKeepingContextVisible += 1;
	}

	const scriptFollowingTheLiveEdge = createChat()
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
		);
	const initialMessagesFollowingTheLiveEdge = scriptFollowingTheLiveEdge.get(0);
	const transportFollowingTheLiveEdge = scriptFollowingTheLiveEdge.transport({ delayMs: 20 });
	const chatFollowingTheLiveEdge = new Chat({
		messages: initialMessagesFollowingTheLiveEdge,
		transport: transportFollowingTheLiveEdge,
	});
	const nextMessageFollowingTheLiveEdge = $derived(
		scriptFollowingTheLiveEdge.next(chatFollowingTheLiveEdge.messages)
	);
	const isBusyFollowingTheLiveEdge = $derived(
		chatFollowingTheLiveEdge.status === "submitted" ||
			chatFollowingTheLiveEdge.status === "streaming"
	);

	function handleSubmitFollowingTheLiveEdge(event: SubmitEvent) {
		event.preventDefault();
		if (!nextMessageFollowingTheLiveEdge || isBusyFollowingTheLiveEdge) {
			return;
		}
		void chatFollowingTheLiveEdge.sendMessage(nextMessageFollowingTheLiveEdge);
	}

	let position = $state<"start" | "end" | "last-anchor">("last-anchor");
	let positionKey = $state(0);

	function handlePositionChange(value: string) {
		if (value === "start" || value === "end" || value === "last-anchor") {
			position = value;
			positionKey += 1;
		}
	}

	const scriptLoadingEarlierMessages = createChat()
		.user("Can you summarize the incident channel?")
		.assistant(
			"The first alert was a delayed export job. It started backing up around 09:42 UTC and triggered the warning once the retry queue crossed the threshold.\n\nNo customer-facing checkout paths were affected, but exports for larger workspaces were running about 12 minutes behind."
		)
		.user("Was checkout affected?")
		.assistant(
			"No checkout errors were reported. Payment authorization, order creation, and confirmation emails stayed inside their normal latency bands.\n\nThe only elevated metric was export queue depth, which maps to analytics downloads instead of checkout."
		)
		.user("What changed in the last deploy?")
		.assistant(
			"Only the export queue worker changed. The deploy moved large CSV jobs onto the shared retry policy, which made each failed attempt hold a worker slot longer than before.\n\nThe app deploy did not include checkout, pricing, or billing API changes."
		)
		.user("Do we need to roll back?")
		.assistant(
			"Not yet. Queue depth is recovering after we reduced retry concurrency, and the oldest pending job is now under five minutes old.\n\nKeep rollback ready if the queue starts climbing again, but the current trend points toward recovery."
		)
		.user("Keep watching for customer-visible issues.")
		.assistant(
			"I will watch the queue and support tags for another 15 minutes. I am tracking export failures, delayed download requests, and any support thread that mentions missing reports.\n\nIf those stay quiet through the next batch window, we can close this as an internal degradation."
		);

	const history = scriptLoadingEarlierMessages.get();
	const INITIAL_VISIBLE_COUNT = 5;

	let demoKeyLoadingEarlierMessages = $state(0);
	let visibleCount = $state(INITIAL_VISIBLE_COUNT);
	const visibleMessages = $derived(history.slice(-visibleCount));
	const canLoadHistory = $derived(visibleCount < history.length);

	const scriptAnimatingNewMessages = createChat()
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
		);

	const initialMessagesAnimatingNewMessages = scriptAnimatingNewMessages.get(0);
	const transportAnimatingNewMessages = scriptAnimatingNewMessages.transport({ delayMs: 15 });
	const chatAnimatingNewMessages = new Chat({
		messages: initialMessagesAnimatingNewMessages,
		transport: transportAnimatingNewMessages,
	});
	const nextMessageAnimatingNewMessages = $derived(
		scriptAnimatingNewMessages.next(chatAnimatingNewMessages.messages)
	);
	const isBusyAnimatingNewMessages = $derived(
		chatAnimatingNewMessages.status === "submitted" ||
			chatAnimatingNewMessages.status === "streaming"
	);

	let presetId = $state<MessageAnimationId>("fade");
	const preset = $derived(MESSAGE_ANIMATIONS[presetId]);
</script>

<Story name="Demo" asChild>
	<MessageScroller.Provider>
		<div class="relative flex flex-col gap-4">
			<Card.Root class="mx-auto h-140 w-full max-w-sm gap-0">
				<Card.Header class="gap-1 border-b">
					<Card.Title>New Chat</Card.Title>
					<Card.Description>How can I help you today?</Card.Description>
					<Card.Action>
						<Tooltip.Root>
							<Tooltip.Trigger>
								{#snippet child({ props })}
									<Button
										{...props}
										variant="outline"
										size="icon"
										aria-label="Reset conversation"
										onclick={() => (chat.messages = initialMessages)}
										disabled={isBusy}
									>
										<RotateCwIcon />
									</Button>
								{/snippet}
							</Tooltip.Trigger>
							<Tooltip.Content>
								<p>Reset</p>
							</Tooltip.Content>
						</Tooltip.Root>
					</Card.Action>
				</Card.Header>
				<Card.Content class="flex-1 overflow-hidden p-0">
					{#if chat.messages.length === 0}
						<Empty.Root class="h-full">
							<Empty.Header>
								<Empty.Media variant="icon">
									<MessageCircleDashedIcon />
								</Empty.Media>
								<Empty.Title>Morning, shadcn!</Empty.Title>
								<Empty.Description>
									What are we working on today? Press send to start a new conversation
								</Empty.Description>
							</Empty.Header>
						</Empty.Root>
					{:else}
						<MessageScroller.Root>
							<MessageScroller.Viewport>
								<MessageScroller.Content aria-busy={isBusy} class="p-(--card-spacing)">
									{#each chat.messages as message (message.id)}
										<MessageAnimated {message} scrollAnchor={message.role === "user"} />
									{/each}
								</MessageScroller.Content>
							</MessageScroller.Viewport>
							<MessageScroller.Button />
						</MessageScroller.Root>
					{/if}
				</Card.Content>
				<Card.Footer class="flex-col gap-2">
					<form onsubmit={handleSubmit} class="w-full">
						<InputGroup.Root>
							<div class="h-14 w-full px-3 py-2.5">
								<span
									class="line-clamp-2 opacity-60 data-[status=ready]:opacity-100"
									data-status={chat.status}
								>
									{#if nextMessage}
										{getMessageText(nextMessage)}
									{:else}
										<span class="text-muted-foreground">
											No messages queued. Reset the conversation.
										</span>
									{/if}
								</span>
							</div>
							<InputGroup.Addon align="block-end" class="pt-1">
								<DropdownMenu.Root>
									<DropdownMenu.Trigger>
										{#snippet child({ props })}
											<InputGroup.Button
												{...props}
												aria-label="Add files"
												type="button"
												size="icon-sm"
												variant="outline"
											>
												<PlusIcon />
											</InputGroup.Button>
										{/snippet}
									</DropdownMenu.Trigger>
									<DropdownMenu.Content align="start" side="top" class="w-44">
										<DropdownMenu.Item>
											<PaperclipIcon />
											Add Photos & Files
										</DropdownMenu.Item>
										<DropdownMenu.Separator />
										<DropdownMenu.Item>
											<ImageIcon />
											Create Image
										</DropdownMenu.Item>
										<DropdownMenu.Item>
											<TelescopeIcon />
											Deep Research
										</DropdownMenu.Item>
										<DropdownMenu.Item>
											<GlobeIcon />
											Web Search
										</DropdownMenu.Item>
									</DropdownMenu.Content>
								</DropdownMenu.Root>
								<InputGroup.Button
									type="submit"
									variant="default"
									size="icon-sm"
									disabled={!nextMessage || isBusy}
									class="ml-auto"
								>
									<ArrowUpIcon />
									<span class="sr-only">Send</span>
								</InputGroup.Button>
							</InputGroup.Addon>
						</InputGroup.Root>
					</form>
				</Card.Footer>
			</Card.Root>
			<div class="px-0.5 text-center text-xs text-muted-foreground">
				Demo is read only. Press send to send messages.
			</div>
		</div>
	</MessageScroller.Provider>
</Story>

<Story name="Anchoring Turns" asChild parameters={{ docs: { description: { story: "A turn is the part of the conversation that starts a new exchange. In a simple\nAI chat, that is usually the user's message and the assistant reply that follows.\n\nAn anchor is the row the viewport should treat as the start of that turn. Mark\nthat row with `scrollAnchor`. When a new anchor is appended, the viewport moves\nit near the top and keeps a peek of the previous item above it, so the new turn\ndoes not feel detached from its context.\n\n```svelte showLineNumbers\n<!-- This tells the scroller to anchor the user's message for the next turn. -->\n<MessageScroller.Item\n  messageId={message.id}\n  scrollAnchor={message.role === \"user\"}\n/>\n```\n\nScroll anchors are not tied to message role. You can turn any row into an anchor:\na user message, a system marker, a handoff event, or anything else that starts a\nmeaningful turn. `MessageScroller` only needs to know which row should anchor the\nviewport.\n\nIn the following example, the user's message is anchored. When you send a new message, the viewport anchors it near the top and appends the assistant reply below it. Toggle the anchor to the assistant's message to see the difference." } } }}>
	<div class="relative flex flex-col gap-4">
		<Card.Root class="mx-auto h-140 w-full max-w-sm gap-0">
			<Card.Header class="border-b">
				<Card.Title>Anchoring Turns</Card.Title>
				<Card.Description>Choose which role settles near the top edge.</Card.Description>
				<Card.Action>
					<Button
						type="button"
						variant="outline"
						size="icon"
						aria-label="Reset anchored turns"
						disabled={messages.length === 0}
						onclick={() => {
							messages = [];
							messageIndex = 0;
						}}
					>
						<RotateCwIcon />
					</Button>
				</Card.Action>
			</Card.Header>
			<Card.Content class="min-h-0 flex-1 overflow-hidden p-0">
				{#if messages.length === 0}
					<Empty.Root class="h-full">
						<Empty.Header>
							<Empty.Media variant="icon">
								<MessageCircleDashedIcon />
							</Empty.Media>
							<Empty.Title>No anchored messages yet</Empty.Title>
							<Empty.Description>
								Send the first message to see the selected role anchor.
							</Empty.Description>
						</Empty.Header>
					</Empty.Root>
				{:else}
					<MessageScroller.Provider>
						<MessageScroller.Root>
							<MessageScroller.Viewport>
								<MessageScroller.Content class="p-(--card-spacing)">
									{#each messages as message (message.id)}
										<MessageAnimated
											{message}
											scrollAnchor={message.role === anchorRole}
											userVariant="muted"
											assistantVariant="ghost"
										/>
									{/each}
								</MessageScroller.Content>
							</MessageScroller.Viewport>
							<MessageScroller.Button />
						</MessageScroller.Root>
					</MessageScroller.Provider>
				{/if}
			</Card.Content>
			<Card.Footer>
				<ToggleGroup.Root
					type="single"
					aria-label="Select scroll anchor role"
					bind:value={() => anchorRole, handleAnchorChange}
				>
					<ToggleGroup.Item value="user" aria-label="Anchor user messages">User</ToggleGroup.Item>
					<ToggleGroup.Item value="assistant" aria-label="Anchor assistant messages">
						Assistant
					</ToggleGroup.Item>
				</ToggleGroup.Root>
				<Button
					type="button"
					size="icon"
					class="ml-auto"
					disabled={!nextMessageAnchoringTurns}
					onclick={sendNextMessage}
				>
					<ArrowUpIcon />
					<span class="sr-only">Send Message</span>
				</Button>
			</Card.Footer>
		</Card.Root>
		<div class="mx-auto max-w-xs px-0.5 text-center text-xs text-muted-foreground">
			Toggle the anchor role, then send messages to compare where turns settle.
		</div>
	</div>
</Story>

<!--
In a group chat, the turn boundary is more specific than "the user message". It is often
the message that asks the model to respond, or a marker like "Marcus joined the
chat". Typing indicators and history controls usually should not anchor.

Because anchoring is role-independent, you can anchor a marker just as easily as
a message.

```svelte showLineNumbers
<MessageScroller.Item messageId="marcus-joined" scrollAnchor>
  <Marker.Root variant="separator">
    <Marker.Content>Marcus joined the chat</Marker.Content>
  </Marker.Root>
</MessageScroller.Item>
```
-->
<Story name="Group Chat" asChild>
	<MessageScroller.Provider>
		<div class="relative flex flex-col gap-4">
			<Card.Root class="mx-auto h-140 w-full max-w-sm gap-0">
				<Card.Header class="gap-1 border-b">
					<Card.Title>Group Chat</Card.Title>
					<Card.Description>
						A group chat with several participants and an assistant. The Marker is marked as a turn.
					</Card.Description>
					<Card.Action>
						<Tooltip.Root>
							<Tooltip.Trigger>
								{#snippet child({ props })}
									<Button
										{...props}
										type="button"
										variant="outline"
										size="icon"
										aria-label="Reset conversation"
										disabled={rockyTurn === "idle"}
										onclick={() => {
											rockyTurn = "idle";
											demoKey += 1;
										}}
									>
										<RotateCwIcon />
									</Button>
								{/snippet}
							</Tooltip.Trigger>
							<Tooltip.Content>
								<p>Reset</p>
							</Tooltip.Content>
						</Tooltip.Root>
					</Card.Action>
				</Card.Header>
				<Card.Content class="min-h-0 flex-1 p-0">
					{#key demoKey}
						<MessageScroller.Root>
							<MessageScroller.Viewport>
								<MessageScroller.Content class="p-(--card-spacing)">
									{#each items as item (item.id)}
										{#if item.type === "message"}
											{@const isCurrentUser = item.sender === "Grace"}
											{@const variant = isCurrentUser
												? "muted"
												: item.role === "assistant"
													? "ghost"
													: "tinted"}
											<MessageScroller.Item messageId={item.id} scrollAnchor={item.scrollAnchor}>
												<Message.Root align={isCurrentUser ? "end" : "start"}>
													<Message.Content>
														{#if !isCurrentUser}
															<Message.Header>{item.sender}</Message.Header>
														{/if}
														<Bubble.Root {variant}>
															<Bubble.Content>{item.text}</Bubble.Content>
														</Bubble.Root>
													</Message.Content>
												</Message.Root>
											</MessageScroller.Item>
										{:else}
											<MessageScroller.Item scrollAnchor={item.scrollAnchor}>
												<Marker.Root variant="separator">
													<Marker.Content>{item.text}</Marker.Content>
												</Marker.Root>
											</MessageScroller.Item>
										{/if}
									{/each}
								</MessageScroller.Content>
							</MessageScroller.Viewport>
							<MessageScroller.Button />
						</MessageScroller.Root>
					{/key}
				</Card.Content>
				<Card.Footer class="flex flex-col items-center gap-2 border-t">
					<Button
						type="button"
						disabled={isComplete}
						onclick={() => (rockyTurn = rockyTurn === "idle" ? "marker" : "message")}
						class="w-full"
						variant="secondary"
					>
						{buttonLabel}
					</Button>
					<p class="text-xs text-muted-foreground">
						{rockyTurn === "idle"
							? "This will create a marker and make it the anchor"
							: "Now send Rocky's reply into the conversation"}
					</p>
				</Card.Footer>
			</Card.Root>
			<div class="mx-auto max-w-sm px-0.5 text-center text-xs text-balance text-muted-foreground">
				When a user joins, a marker is created. scrollAnchor on the marker marks it as the next turn
			</div>
		</div>
	</MessageScroller.Provider>
</Story>

<Story name="Keeping Context Visible" asChild parameters={{ docs: { description: { story: "When a new turn starts, it should still feel like part of the same continuous\nthread. `scrollPreviousItemPeek` keeps a slice of the previous item visible\nabove the anchor, so the reader keeps their context instead of feeling like the\nconversation restarted on a blank page.\n\n```svelte showLineNumbers\n<!-- Keep 64px of the previous turn visible above the newly anchored row. -->\n<MessageScroller.Provider scrollPreviousItemPeek={64}>\n  <MessageScroller.Root>\n    <!-- anchored turns -->\n  </MessageScroller.Root>\n</MessageScroller.Provider>\n```\n\nAdjust the peek amount in the example below to see how it affects the conversation." } } }}>
	{#key demoKeyKeepingContextVisible}
		<MessageScroller.Provider scrollMargin={24} scrollPreviousItemPeek={peek}>
			<div class="relative flex flex-col gap-4">
				<Card.Root class="mx-auto h-140 w-full max-w-sm gap-0">
					<Card.Header class="gap-1 border-b">
						<Card.Title>Keeping Context Visible</Card.Title>
						<Card.Description>New turns keep part of the previous reply in view.</Card.Description>
						<Card.Action>
							<Tooltip.Root>
								<Tooltip.Trigger>
									{#snippet child({ props })}
										<Button
											{...props}
											variant="outline"
											size="icon"
											aria-label="Reset context example"
											disabled={isBusyKeepingContextVisible}
											onclick={reset}
										>
											<RotateCwIcon />
										</Button>
									{/snippet}
								</Tooltip.Trigger>
								<Tooltip.Content>
									<p>Reset</p>
								</Tooltip.Content>
							</Tooltip.Root>
						</Card.Action>
					</Card.Header>
					<Card.Content class="flex-1 overflow-hidden p-0">
						<MessageScroller.Root>
							<MessageScroller.Viewport>
								<MessageScroller.Content
									aria-busy={isBusyKeepingContextVisible}
									class="p-(--card-spacing)"
								>
									{#each chatKeepingContextVisible.messages as message (message.id)}
										<MessageAnimated {message} scrollAnchor={message.role === "user"} />
									{/each}
								</MessageScroller.Content>
							</MessageScroller.Viewport>
							<MessageScroller.Button />
						</MessageScroller.Root>
					</Card.Content>
					<Card.Footer class="flex-col gap-2">
						<form onsubmit={handleSubmitKeepingContextVisible} class="w-full">
							<InputGroup.Root>
								<div class="h-14 w-full px-3 py-2.5">
									<span
										class="line-clamp-2 opacity-60 data-[status=ready]:opacity-100"
										data-status={chatKeepingContextVisible.status}
									>
										{#if nextMessageKeepingContextVisible}
											{getMessageText(nextMessageKeepingContextVisible)}
										{:else}
											<span class="text-muted-foreground">
												No messages queued. Reset the context.
											</span>
										{/if}
									</span>
								</div>
								<InputGroup.Addon align="block-end" class="pt-1">
									<DropdownMenu.Root>
										<DropdownMenu.Trigger>
											{#snippet child({ props })}
												<InputGroup.Button
													{...props}
													aria-label="Add files"
													type="button"
													size="icon-sm"
													variant="outline"
												>
													<PlusIcon />
												</InputGroup.Button>
											{/snippet}
										</DropdownMenu.Trigger>
										<DropdownMenu.Content align="start" side="top" class="w-44">
											<DropdownMenu.Item>
												<PaperclipIcon />
												Add Photos & Files
											</DropdownMenu.Item>
											<DropdownMenu.Separator />
											<DropdownMenu.Item>
												<ImageIcon />
												Create Image
											</DropdownMenu.Item>
											<DropdownMenu.Item>
												<TelescopeIcon />
												Deep Research
											</DropdownMenu.Item>
											<DropdownMenu.Item>
												<GlobeIcon />
												Web Search
											</DropdownMenu.Item>
										</DropdownMenu.Content>
									</DropdownMenu.Root>
									<div class="flex w-28 items-center gap-2">
										<span class="text-xs text-muted-foreground tabular-nums">{peek}px</span>
										<Slider
											type="single"
											aria-label="Previous context peek"
											bind:value={peek}
											min={64}
											max={128}
											step={1}
											disabled={isBusyKeepingContextVisible}
										/>
									</div>
									<InputGroup.Button
										type="submit"
										variant="default"
										size="icon-sm"
										disabled={!nextMessageKeepingContextVisible || isBusyKeepingContextVisible}
										class="ml-auto"
									>
										<ArrowUpIcon />
										<span class="sr-only">Send</span>
									</InputGroup.Button>
								</InputGroup.Addon>
							</InputGroup.Root>
						</form>
					</Card.Footer>
				</Card.Root>
				<div class="px-0.5 text-center text-xs text-muted-foreground">
					Adjust the slider and send. Observe the previous message peak
				</div>
			</div>
		</MessageScroller.Provider>
	{/key}
</Story>

<Story name="Following the Live Edge" asChild parameters={{ docs: { description: { story: "When the reader is at the live edge, either because they stayed there or\nreturned there, `autoScroll` keeps streamed replies in view as they grow.\nScrolling away from the live edge releases the view, whether by wheel, touch,\nkeyboard scroll keys, or dragging the scrollbar. An explicit message jump\nreleases it too. New chunks can then arrive without moving the reader.\n\n`autoScroll` composes with turn anchoring. When a new turn anchors near the\ntop, the view stays put while the reply streams into the room below it. Once\nthe reply fills the viewport, the reader is back at the live edge and\nfollow-output takes over from the anchor.\n\n```svelte showLineNumbers\n<MessageScroller.Provider autoScroll>\n  <MessageScroller.Root>\n    <!-- streamed turns -->\n  </MessageScroller.Root>\n</MessageScroller.Provider>\n```" } } }}>
	<MessageScroller.Provider autoScroll>
		<div class="relative flex flex-col gap-4">
			<Card.Root class="mx-auto h-140 w-full max-w-sm gap-0">
				<Card.Header class="gap-1 border-b">
					<Card.Title>Streaming Messages</Card.Title>
					<Card.Description>Auto-scroll follows the live edge of the conversation.</Card.Description>
					<Card.Action>
						<Tooltip.Root>
							<Tooltip.Trigger>
								{#snippet child({ props })}
									<Button
										{...props}
										variant="outline"
										size="icon"
										aria-label="Reset stream"
										onclick={() =>
											(chatFollowingTheLiveEdge.messages = initialMessagesFollowingTheLiveEdge)}
										disabled={chatFollowingTheLiveEdge.messages.length === 0 ||
											isBusyFollowingTheLiveEdge}
									>
										<RotateCwIcon />
									</Button>
								{/snippet}
							</Tooltip.Trigger>
							<Tooltip.Content>
								<p>Reset</p>
							</Tooltip.Content>
						</Tooltip.Root>
					</Card.Action>
				</Card.Header>
				<Card.Content class="flex-1 overflow-hidden p-0">
					{#if chatFollowingTheLiveEdge.messages.length === 0}
						<Empty.Root class="h-full">
							<Empty.Header>
								<Empty.Media variant="icon">
									<MessageCircleDashedIcon />
								</Empty.Media>
								<Empty.Title>Ready to Stream</Empty.Title>
								<Empty.Description>Press send to stream a scripted launch summary.</Empty.Description>
							</Empty.Header>
						</Empty.Root>
					{:else}
						<MessageScroller.Root>
							<MessageScroller.Viewport>
								<MessageScroller.Content
									aria-busy={isBusyFollowingTheLiveEdge}
									class="p-(--card-spacing)"
								>
									{#each chatFollowingTheLiveEdge.messages as message (message.id)}
										<MessageAnimated {message} scrollAnchor={message.role === "user"} />
									{/each}
								</MessageScroller.Content>
							</MessageScroller.Viewport>
							<MessageScroller.Button />
						</MessageScroller.Root>
					{/if}
				</Card.Content>
				<Card.Footer class="flex-col gap-2">
					<form onsubmit={handleSubmitFollowingTheLiveEdge} class="w-full">
						<InputGroup.Root>
							<div class="h-14 w-full px-3 py-2.5">
								<span
									class="line-clamp-2 opacity-60 data-[status=ready]:opacity-100"
									data-status={chatFollowingTheLiveEdge.status}
								>
									{#if nextMessageFollowingTheLiveEdge}
										{getMessageText(nextMessageFollowingTheLiveEdge)}
									{:else}
										<span class="text-muted-foreground"> No messages queued. Reset the stream. </span>
									{/if}
								</span>
							</div>
							<InputGroup.Addon align="block-end" class="pt-1">
								<DropdownMenu.Root>
									<DropdownMenu.Trigger>
										{#snippet child({ props })}
											<InputGroup.Button
												{...props}
												aria-label="Add files"
												type="button"
												size="icon-sm"
												variant="outline"
											>
												<PlusIcon />
											</InputGroup.Button>
										{/snippet}
									</DropdownMenu.Trigger>
									<DropdownMenu.Content align="start" side="top" class="w-44">
										<DropdownMenu.Item>
											<PaperclipIcon />
											Add Photos & Files
										</DropdownMenu.Item>
										<DropdownMenu.Separator />
										<DropdownMenu.Item>
											<ImageIcon />
											Create Image
										</DropdownMenu.Item>
										<DropdownMenu.Item>
											<TelescopeIcon />
											Deep Research
										</DropdownMenu.Item>
										<DropdownMenu.Item>
											<GlobeIcon />
											Web Search
										</DropdownMenu.Item>
									</DropdownMenu.Content>
								</DropdownMenu.Root>
								<InputGroup.Button
									type="submit"
									variant="default"
									size="icon-sm"
									disabled={!nextMessageFollowingTheLiveEdge || isBusyFollowingTheLiveEdge}
									class="ml-auto"
								>
									<ArrowUpIcon />
									<span class="sr-only">Send</span>
								</InputGroup.Button>
							</InputGroup.Addon>
						</InputGroup.Root>
					</form>
				</Card.Footer>
			</Card.Root>
			<div class="px-0.5 text-center text-xs text-muted-foreground">
				Streaming is simulated. `autoScroll` is enabled.
			</div>
		</div>
	</MessageScroller.Provider>
</Story>

<Story name="Opening Saved Threads" asChild parameters={{ docs: { description: { story: "It can seem reasonable to reopen a saved thread at the absolute end of the\ntranscript, but that often drops the reader into the conversation without enough\ncontext. A better default is `\"last-anchor\"`: show the last meaningful turn,\nlike the user's latest message, with the reply below it.\n\nThat gives the reader an immediate place in the thread. They can see what they\nasked, where the answer starts, and continue from there without reconstructing\nthe conversation from the bottom edge.\n\n```svelte showLineNumbers\n<MessageScroller.Provider defaultScrollPosition=\"last-anchor\">\n  <MessageScroller.Root>\n    <!-- transcript -->\n  </MessageScroller.Root>\n</MessageScroller.Provider>\n```" } } }}>
	<div class="relative flex flex-col gap-4">
		<Card.Root class="mx-auto h-140 w-full max-w-sm gap-0">
			<Card.Header class="gap-1 border-b">
				<Card.Title>Opening Position</Card.Title>
				<Card.Description>Choose where a saved transcript opens.</Card.Description>
			</Card.Header>
			<Card.Content class="flex-1 overflow-hidden p-0">
				<MessageScroller.Provider>
					<OpeningPositionScroller {position} {positionKey} />
				</MessageScroller.Provider>
			</Card.Content>
			<Card.Footer class="flex items-center justify-center border-t">
				<Tabs.Root value={position} onValueChange={handlePositionChange} class="w-full">
					<Tabs.List class="w-full">
						<Tabs.Trigger value="start">start</Tabs.Trigger>
						<Tabs.Trigger value="end">end</Tabs.Trigger>
						<Tabs.Trigger value="last-anchor">last-anchor</Tabs.Trigger>
					</Tabs.List>
				</Tabs.Root>
			</Card.Footer>
		</Card.Root>
		<div class="mx-auto max-w-sm px-0.5 text-center text-xs text-muted-foreground">
			Toggle the defaultScrollPosition to see where the transcript starts when you open the thread
		</div>
	</div>
</Story>

<!--
Loading earlier messages should not move the conversation the reader is already
looking at. When older rows are prepended above the current transcript,
`MessageScroller.Viewport` preserves the visible row so the reader stays in the
same place while history loads above them.

This is enabled by default through `preserveScrollOnPrepend`.
-->
<Story name="Loading Earlier Messages" asChild>
	<MessageScroller.Provider>
		<div class="relative flex flex-col gap-4">
			<Card.Root class="mx-auto h-140 w-full max-w-sm gap-0">
				<Card.Header class="gap-1 border-b">
					<Card.Title>Load History</Card.Title>
					<Card.Description>Prepended messages keep your place.</Card.Description>
					<Card.Action>
						<Tooltip.Root>
							<Tooltip.Trigger>
								{#snippet child({ props })}
									<Button
										{...props}
										type="button"
										variant="outline"
										size="icon"
										aria-label="Reset loaded messages"
										disabled={visibleCount === INITIAL_VISIBLE_COUNT}
										onclick={() => {
											visibleCount = INITIAL_VISIBLE_COUNT;
											demoKeyLoadingEarlierMessages += 1;
										}}
									>
										<RotateCwIcon />
									</Button>
								{/snippet}
							</Tooltip.Trigger>
							<Tooltip.Content>
								<p>Reset</p>
							</Tooltip.Content>
						</Tooltip.Root>
					</Card.Action>
				</Card.Header>
				<Card.Content class="flex-1 overflow-hidden p-0">
					{#key demoKeyLoadingEarlierMessages}
						<MessageScroller.Root>
							<MessageScroller.Viewport>
								<MessageScroller.Content class="p-(--card-spacing)">
									{#each visibleMessages as message (message.id)}
										{@const isUserMessage = message.role === "user"}
										{@const paragraphs = getMessageText(message)
											.split(/\n\s*\n/)
											.map((paragraph: string) => paragraph.trim())
											.filter(Boolean)}
										<MessageScroller.Item messageId={message.id}>
											<Message.Root align={isUserMessage ? "end" : "start"}>
												<Message.Content>
													<Bubble.Root variant={isUserMessage ? "muted" : "ghost"}>
														<Bubble.Content class="space-y-2">
															{#each paragraphs as paragraph, index (`${message.id}-${index}`)}
																<p class="whitespace-pre-wrap">{paragraph}</p>
															{/each}
														</Bubble.Content>
													</Bubble.Root>
												</Message.Content>
											</Message.Root>
										</MessageScroller.Item>
									{/each}
									<MessageScroller.Item scrollAnchor={false}>
										<Marker.Root variant="separator">
											<Marker.Content>End of Conversation</Marker.Content>
										</Marker.Root>
									</MessageScroller.Item>
								</MessageScroller.Content>
							</MessageScroller.Viewport>
							<MessageScroller.Button />
						</MessageScroller.Root>
					{/key}
				</Card.Content>
				<Card.Footer class="flex flex-col items-center gap-2 border-t">
					<Button
						type="button"
						disabled={!canLoadHistory}
						onclick={() => {
							visibleCount = history.length;
							toast("History loaded", {
								description: "Scroll up to see earlier messages.",
							});
						}}
						class="w-full"
						variant="secondary"
					>
						{canLoadHistory ? "Load History" : "History Loaded"}
					</Button>
					<p class="text-xs text-muted-foreground">
						Restore earlier messages while keeping your place.
					</p>
				</Card.Footer>
			</Card.Root>
			<div class="mx-auto max-w-sm px-0.5 text-center text-xs text-balance text-muted-foreground">
				Click Load History to load the entire conversation
			</div>
		</div>
	</MessageScroller.Provider>
</Story>

<!--
`MessageScroller.Item` can be animated directly. Keep `messageId` and `scrollAnchor`
on it, and use transform and opacity for the entrance.

A common chat pattern is to animate the user's message when it is sent, then let
the assistant reply stream into a regular row below it. Start the user row below
its final position so it feels like it rises from the live edge of the viewport.

```svelte showLineNumbers
<MessageScroller.Item
  class="animate-in fade-in slide-in-from-bottom-2 duration-300"
  messageId={message.id}
  scrollAnchor
/>
```
-->
<Story name="Animating New Messages" asChild>
	<div class="relative flex flex-col gap-4">
		<Card.Root class="mx-auto h-140 w-full max-w-sm gap-0">
			<Card.Header class="border-b">
				<Card.Title>Animation</Card.Title>
				<Card.Description>
					Choose how user messages are animated when they are added to the conversation.
				</Card.Description>
				<Card.Action class="flex items-center gap-2">
					<Button
						type="button"
						variant="outline"
						size="icon"
						aria-label="Reset animated messages"
						disabled={chatAnimatingNewMessages.messages.length === 0 || isBusyAnimatingNewMessages}
						onclick={() =>
							(chatAnimatingNewMessages.messages = initialMessagesAnimatingNewMessages)}
					>
						<RotateCwIcon />
					</Button>
				</Card.Action>
			</Card.Header>
			<Card.Content class="min-h-0 flex-1 overflow-hidden p-0">
				{#if chatAnimatingNewMessages.messages.length === 0}
					<Empty.Root class="h-full">
						<Empty.Header>
							<Empty.Media variant="icon">
								<MessageCircleDashedIcon />
							</Empty.Media>
							<Empty.Title>No Messages Yet</Empty.Title>
							<Empty.Description>Click the button below to send the first message.</Empty.Description>
						</Empty.Header>
					</Empty.Root>
				{:else}
					<MessageScroller.Provider>
						<MessageScroller.Root>
							<MessageScroller.Viewport>
								<MessageScroller.Content
									aria-busy={isBusyAnimatingNewMessages}
									class="p-(--card-spacing)"
								>
									{#each chatAnimatingNewMessages.messages as message (message.id)}
										<MessageAnimated
											{message}
											animationPreset={preset}
											userVariant="muted"
											assistantVariant="ghost"
										/>
									{/each}
								</MessageScroller.Content>
							</MessageScroller.Viewport>
							<MessageScroller.Button />
						</MessageScroller.Root>
					</MessageScroller.Provider>
				{/if}
			</Card.Content>
			<Card.Footer class="border-t">
				<Select.Root type="single" bind:value={presetId}>
					<Select.Trigger aria-label="Animation preset">{preset.name}</Select.Trigger>
					<Select.Content align="start" side="top">
						<Select.Group>
							{#each Object.values(MESSAGE_ANIMATIONS) as animation (animation.id)}
								<Select.Item value={animation.id} label={animation.name}>{animation.name}</Select.Item
								>
							{/each}
						</Select.Group>
					</Select.Content>
				</Select.Root>
				<Button
					type="button"
					size="icon"
					class="ml-auto"
					disabled={!nextMessageAnimatingNewMessages || isBusyAnimatingNewMessages}
					onclick={() => {
						if (!nextMessageAnimatingNewMessages || isBusyAnimatingNewMessages) {
							return;
						}

						void chatAnimatingNewMessages.sendMessage(nextMessageAnimatingNewMessages);
					}}
				>
					<ArrowUpIcon />
					<span class="sr-only">Send Message</span>
				</Button>
			</Card.Footer>
		</Card.Root>
		<div class="mx-auto max-w-sm px-0.5 text-center text-xs text-balance text-muted-foreground">
			Select an animation then click send to see it in action.
		</div>
	</div>
</Story>

<!--
Search results, permalinks, outline items, and toolbar buttons often need to
drive the transcript from outside the message list. Use `useMessageScroller` for
those controls. Because the hooks read from `MessageScroller.Provider`, they work
in any component inside the provider, including controls rendered outside the
`MessageScroller.Root` frame.

```svelte showLineNumbers
<script lang="ts">
  import { useMessageScroller } from "$lib/components/ui/message-scroller/index.js";

  const { scrollToMessage, scrollToEnd, scrollToStart } = useMessageScroller();
</script>
```
-->
<Story name="Jumping to Messages" asChild>
	<MessageScroller.Provider defaultScrollPosition="end">
		<div class="relative flex flex-col gap-4">
			<Card.Root class="mx-auto h-140 w-full max-w-sm gap-0">
				<Card.Header class="gap-1 border-b">
					<Card.Title>Commands</Card.Title>
					<Card.Description>Drive the transcript from outside.</Card.Description>
					<Card.Action>
						<CommandsMenu
							userMessages={[
								{
									id: "command-activation",
									role: "user",
									parts: [
										{
											type: "text",
											text: "We're seeing activation dip after workspace creation. Can you help me find the likely step?",
										},
									],
								},
								{
									id: "command-compare",
									role: "user",
									parts: [
										{
											type: "text",
											text: "What should I compare before we change the onboarding flow?",
										},
									],
								},
								{
									id: "command-experiment",
									role: "user",
									parts: [{ type: "text", text: "Can you turn that into an experiment?" }],
								},
								{
									id: "command-risk",
									role: "user",
									parts: [{ type: "text", text: "What's the risk if we delay the invite prompt?" }],
								},
							]}
						/>
					</Card.Action>
				</Card.Header>
				<Card.Content class="flex-1 overflow-hidden p-0">
					<MessageScroller.Root>
						<MessageScroller.Viewport>
							<MessageScroller.Content class="p-(--card-spacing)">
								<MessageScroller.Item messageId="command-activation" scrollAnchor>
									<Message.Root align="end">
										<Message.Content>
											<Bubble.Root variant="muted">
												<Bubble.Content class="space-y-2">
													<p class="whitespace-pre-wrap">
														We're seeing activation dip after workspace creation. Can you help me find the likely step?
													</p>
												</Bubble.Content>
											</Bubble.Root>
										</Message.Content>
									</Message.Root>
								</MessageScroller.Item>
								<MessageScroller.Item messageId="msg-1" scrollAnchor={false}>
									<Message.Root align="start">
										<Message.Content>
											<Bubble.Root variant="ghost">
												<Bubble.Content class="space-y-2">
													<p class="whitespace-pre-wrap">
														The sharpest drop is between creating the workspace and inviting the first teammate.
													</p>
													<p class="whitespace-pre-wrap">
														Workspace creation is still healthy, but the invite step is where users pause. That suggests the product is asking for collaboration before the user has enough confidence in the workspace.
													</p>
												</Bubble.Content>
											</Bubble.Root>
										</Message.Content>
									</Message.Root>
								</MessageScroller.Item>
								<MessageScroller.Item messageId="command-compare" scrollAnchor>
									<Message.Root align="end">
										<Message.Content>
											<Bubble.Root variant="muted">
												<Bubble.Content class="space-y-2">
													<p class="whitespace-pre-wrap">
														What should I compare before we change the onboarding flow?
													</p>
												</Bubble.Content>
											</Bubble.Root>
										</Message.Content>
									</Message.Root>
								</MessageScroller.Item>
								<MessageScroller.Item messageId="msg-2" scrollAnchor={false}>
									<Message.Root align="start">
										<Message.Content>
											<Bubble.Root variant="ghost">
												<Bubble.Content class="space-y-2">
													<p class="whitespace-pre-wrap">Compare three cohorts:</p>
													<p class="whitespace-pre-wrap">
														{"1. Users who choose a template before inviting teammates.\n2. Users who start from a blank workspace.\n3. Users who skip invites and return within 24 hours."}
													</p>
													<p class="whitespace-pre-wrap">
														If template users invite faster, the fix is probably better first-run guidance rather than a louder invite prompt.
													</p>
												</Bubble.Content>
											</Bubble.Root>
										</Message.Content>
									</Message.Root>
								</MessageScroller.Item>
								<MessageScroller.Item messageId="command-experiment" scrollAnchor>
									<Message.Root align="end">
										<Message.Content>
											<Bubble.Root variant="muted">
												<Bubble.Content class="space-y-2">
													<p class="whitespace-pre-wrap">Can you turn that into an experiment?</p>
												</Bubble.Content>
											</Bubble.Root>
										</Message.Content>
									</Message.Root>
								</MessageScroller.Item>
								<MessageScroller.Item messageId="msg-3" scrollAnchor={false}>
									<Message.Root align="start">
										<Message.Content>
											<Bubble.Root variant="ghost">
												<Bubble.Content class="space-y-2">
													<p class="whitespace-pre-wrap">
														Yes. Create a variant that shows a short checklist after workspace creation:
													</p>
													<p class="whitespace-pre-wrap">
														{"- Pick a template.\n- Add one project detail.\n- Invite a teammate when the workspace has context."}
													</p>
													<p class="whitespace-pre-wrap">
														Measure first invite completion, 24-hour return rate, and whether teams create a second project.
													</p>
												</Bubble.Content>
											</Bubble.Root>
										</Message.Content>
									</Message.Root>
								</MessageScroller.Item>
								<MessageScroller.Item messageId="command-risk" scrollAnchor>
									<Message.Root align="end">
										<Message.Content>
											<Bubble.Root variant="muted">
												<Bubble.Content class="space-y-2">
													<p class="whitespace-pre-wrap">
														What's the risk if we delay the invite prompt?
													</p>
												</Bubble.Content>
											</Bubble.Root>
										</Message.Content>
									</Message.Root>
								</MessageScroller.Item>
								<MessageScroller.Item messageId="msg-4" scrollAnchor={false}>
									<Message.Root align="start">
										<Message.Content>
											<Bubble.Root variant="ghost">
												<Bubble.Content class="space-y-2">
													<p class="whitespace-pre-wrap">
														The main risk is reducing team creation for accounts that already know who they want to invite.
													</p>
													<p class="whitespace-pre-wrap">
														To protect that path, keep the invite action visible in the header and only change the primary empty-state guidance. That gives confident teams a direct route without forcing uncertain users through the invite step too early.
													</p>
												</Bubble.Content>
											</Bubble.Root>
										</Message.Content>
									</Message.Root>
								</MessageScroller.Item>
							</MessageScroller.Content>
						</MessageScroller.Viewport>
						<MessageScroller.Button />
					</MessageScroller.Root>
				</Card.Content>
			</Card.Root>
			<div class="mx-auto max-w-sm px-0.5 text-center text-xs text-balance text-muted-foreground">
				Use the controls to jump to any message in the conversation.
			</div>
		</div>
	</MessageScroller.Provider>
</Story>

<!--
Use `useMessageScrollerVisibility` to track the reader's position in the
conversation. A common example is a table-of-contents or a jump menu that
highlights the current anchored turn.

```svelte showLineNumbers
<script lang="ts">
  import { useMessageScrollerVisibility } from "$lib/components/ui/message-scroller/index.js";

  const visibility = useMessageScrollerVisibility();
</script>
```
-->
<Story name="Tracking the Reader's Position" asChild>
	<MessageScroller.Provider scrollMargin={12}>
		<div class="relative flex flex-col gap-4">
			<div class="relative mx-auto w-full max-w-sm">
				<Card.Root class="h-140 w-full gap-0">
					<Card.Header class="gap-1 border-b">
						<Card.Title>Transcript Outline</Card.Title>
						<Card.Description>Track the current anchored turn.</Card.Description>
					</Card.Header>
					<Card.Content class="flex-1 overflow-hidden p-0">
						<MessageScroller.Root>
							<MessageScroller.Viewport>
								<MessageScroller.Content class="p-(--card-spacing)">
									<MessageScroller.Item messageId="vis-brief" scrollAnchor>
										<Message.Root align="end">
											<Message.Content>
												<Bubble.Root variant="muted">
													<Bubble.Content class="space-y-2">
														<p class="whitespace-pre-wrap">
															Review the incident handoff and tell me what to read first.
														</p>
													</Bubble.Content>
												</Bubble.Root>
											</Message.Content>
										</Message.Root>
									</MessageScroller.Item>
									<MessageScroller.Item messageId="msg-1" scrollAnchor={false}>
										<Message.Root align="start">
											<Message.Content>
												<Bubble.Root variant="ghost">
													<Bubble.Content class="space-y-2">
														<p class="whitespace-pre-wrap">
															Start with the summary and the impact section. The regression affected the upload queue, but the recovery path completed for every queued job.
														</p>
													</Bubble.Content>
												</Bubble.Root>
											</Message.Content>
										</Message.Root>
									</MessageScroller.Item>
									<MessageScroller.Item messageId="vis-impact" scrollAnchor>
										<Message.Root align="end">
											<Message.Content>
												<Bubble.Root variant="muted">
													<Bubble.Content class="space-y-2">
														<p class="whitespace-pre-wrap">What was the customer impact?</p>
													</Bubble.Content>
												</Bubble.Root>
											</Message.Content>
										</Message.Root>
									</MessageScroller.Item>
									<MessageScroller.Item messageId="msg-2" scrollAnchor={false}>
										<Message.Root align="start">
											<Message.Content>
												<Bubble.Root variant="ghost">
													<Bubble.Content class="space-y-2">
														<p class="whitespace-pre-wrap">
															Impact was limited to delayed processing.
														</p>
														<p class="whitespace-pre-wrap">
															No records were dropped, and the reconciliation worker confirmed each retry batch. Support saw confusion from two customers, but there were no checkout or billing errors.
														</p>
													</Bubble.Content>
												</Bubble.Root>
											</Message.Content>
										</Message.Root>
									</MessageScroller.Item>
									<MessageScroller.Item messageId="vis-actions" scrollAnchor>
										<Message.Root align="end">
											<Message.Content>
												<Bubble.Root variant="muted">
													<Bubble.Content class="space-y-2">
														<p class="whitespace-pre-wrap">What actions are open?</p>
													</Bubble.Content>
												</Bubble.Root>
											</Message.Content>
										</Message.Root>
									</MessageScroller.Item>
									<MessageScroller.Item messageId="msg-3" scrollAnchor={false}>
										<Message.Root align="start">
											<Message.Content>
												<Bubble.Root variant="ghost">
													<Bubble.Content class="space-y-2">
														<p class="whitespace-pre-wrap">
															Keep the retry window enabled until the next deploy, then add a queue-depth alert as the long-term fix.
														</p>
														<p class="whitespace-pre-wrap">
															The alert should fire on sustained queue growth, not a single short spike.
														</p>
													</Bubble.Content>
												</Bubble.Root>
											</Message.Content>
										</Message.Root>
									</MessageScroller.Item>
									<MessageScroller.Item messageId="vis-checklist" scrollAnchor>
										<Message.Root align="end">
											<Message.Content>
												<Bubble.Root variant="muted">
													<Bubble.Content class="space-y-2">
														<p class="whitespace-pre-wrap">Give me the follow-up checklist.</p>
													</Bubble.Content>
												</Bubble.Root>
											</Message.Content>
										</Message.Root>
									</MessageScroller.Item>
									<MessageScroller.Item messageId="msg-4" scrollAnchor={false}>
										<Message.Root align="start">
											<Message.Content>
												<Bubble.Root variant="ghost">
													<Bubble.Content class="space-y-2">
														<p class="whitespace-pre-wrap">
															After that, compare the queue recovery graph with the deploy timeline so the handoff shows exactly when processing returned to baseline. That makes it easier for support and engineering to answer the same customer questions without re-reading the whole incident thread.
														</p>
														<p class="whitespace-pre-wrap">
															I would also add a short owner note beside each follow-up item. The checklist is small, but ownership keeps the retry-window decision, alert tuning, and support macro from drifting into separate follow-up conversations.
														</p>
														<p class="whitespace-pre-wrap">
															Keep the retry window enabled until the next deploy, then add a queue-depth alert as the long-term fix.
														</p>
														<p class="whitespace-pre-wrap">
															The alert should fire on sustained queue growth, not a single short spike.
														</p>
													</Bubble.Content>
												</Bubble.Root>
											</Message.Content>
										</Message.Root>
									</MessageScroller.Item>
								</MessageScroller.Content>
							</MessageScroller.Viewport>
							<MessageScroller.Button />
						</MessageScroller.Root>
					</Card.Content>
				</Card.Root>
				<div class="absolute top-1/2 -right-12 -translate-y-1/2">
					<VisibilityOutline
						userMessages={[
							{
								id: "vis-brief",
								role: "user",
								parts: [
									{
										type: "text",
										text: "Review the incident handoff and tell me what to read first.",
									},
								],
							},
							{
								id: "vis-impact",
								role: "user",
								parts: [{ type: "text", text: "What was the customer impact?" }],
							},
							{
								id: "vis-actions",
								role: "user",
								parts: [{ type: "text", text: "What actions are open?" }],
							},
							{
								id: "vis-checklist",
								role: "user",
								parts: [{ type: "text", text: "Give me the follow-up checklist." }],
							},
						]}
					/>
				</div>
			</div>
			<div class="mx-auto max-w-sm px-0.5 text-center text-xs text-muted-foreground">
				Open the outline to jump between anchored turns as you read.
			</div>
		</div>
	</MessageScroller.Provider>
</Story>

<!--
Use `useMessageScrollerScrollable` when you need scroll state in JavaScript, such
as a status indicator or a custom "jump to latest" control. It reports which
edges the viewport can still scroll toward; "at the start/end" is the negation
(`!start` / `!end`), and "scrollable at all" is `start || end`. For styling the
scroller itself, prefer the `data-scrollable` attribute.

```svelte showLineNumbers
<script lang="ts">
  import { useMessageScrollerScrollable } from "$lib/components/ui/message-scroller/index.js";

  const scrollable = useMessageScrollerScrollable();
</script>
```
-->
<Story name="Reading Scroll State" asChild>
	<div class="mx-auto flex w-full max-w-sm flex-col gap-4">
		<Card.Root class="h-140 w-full gap-0 overflow-hidden">
			<Card.Header class="gap-1 border-b">
				<Card.Title>Scroll Status</Card.Title>
				<Card.Description>
					Where the reader can go scroll to based on current scroll position.
				</Card.Description>
			</Card.Header>
			<MessageScroller.Provider defaultScrollPosition="start">
				<Card.Content class="flex-1 overflow-hidden p-0">
					<MessageScroller.Root>
						<MessageScroller.Viewport>
							<MessageScroller.Content class="gap-4 p-(--card-spacing)">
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
							</MessageScroller.Content>
						</MessageScroller.Viewport>
						<MessageScroller.Button />
					</MessageScroller.Root>
				</Card.Content>
				<ScrollStateFooter />
			</MessageScroller.Provider>
		</Card.Root>
		<div class="px-0.5 text-center text-xs text-muted-foreground">
			Scroll the transcript to see the footer update.
		</div>
	</div>
</Story>

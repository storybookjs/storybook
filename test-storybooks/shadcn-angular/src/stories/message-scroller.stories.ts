import { MessageScrollerTranscriptRow } from '../lib/message-scroller-transcript-row';
import {
	ANCHORING_SCRIPT,
	ANIMATION_SCRIPT,
	COMMANDS_SCRIPT,
	DemoMessage,
	HISTORY_SCRIPT,
	MAIN_CHAT_SCRIPT,
	OPENING_POSITION_SCRIPT,
	ScriptedChatRunner,
	VISIBILITY_SCRIPT,
	createScrollableScript,
	trimMessageText,
} from '../lib/message-scroller.shared';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
	lucideArrowUp,
	lucideGlobe,
	lucideImage,
	lucideMessageCircleDashed,
	lucidePaperclip,
	lucidePlus,
	lucideRotateCw,
	lucideTelescope,
} from '@ng-icons/lucide';
import { injectBrnMessageScroller } from '@spartan-ng/brain/message-scroller';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmBubbleImports } from '@spartan-ng/helm/bubble';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmEmptyImports } from '@spartan-ng/helm/empty';
import { HlmHoverCardImports } from '@spartan-ng/helm/hover-card';
import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { HlmMarkerImports } from '@spartan-ng/helm/marker';
import { HlmMessageImports } from '@spartan-ng/helm/message';
import { HlmMessageScroller, HlmMessageScrollerImports } from '@spartan-ng/helm/message-scroller';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HlmSliderImports } from '@spartan-ng/helm/slider';
import { HlmTabsImports } from '@spartan-ng/helm/tabs';
import { HlmToggleGroupImports } from '@spartan-ng/helm/toggle-group';
import { HlmTooltipImports } from '@spartan-ng/helm/tooltip';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/**
 * A chat transcript scroller that anchors turns, follows streamed replies, and preserves position
 * when history loads.
 */
const meta = preview.meta({
	title: 'Components/Message Scroller',
	component: HlmMessageScroller,
	decorators: [
		moduleMetadata({
			imports: [
				HlmMessageScrollerImports,
				HlmCardImports,
				HlmButtonImports,
				HlmEmptyImports,
				HlmInputGroupImports,
				HlmDropdownMenuImports,
				HlmTooltipImports,
				MessageScrollerTranscriptRow,
				NgIcon,
				HlmToggleGroupImports,
				HlmMessageImports,
				HlmBubbleImports,
				HlmMarkerImports,
				HlmSliderImports,
				HlmSelectImports,
			],
			providers: [
				provideIcons({ lucideArrowUp,
				lucideGlobe,
				lucideImage,
				lucideMessageCircleDashed,
				lucidePaperclip,
				lucidePlus,
				lucideRotateCw,
				lucideTelescope }),
			],
		}),
	],
});

export const Demo = meta.story({
	render: () => {
		const _chat = new ScriptedChatRunner(MAIN_CHAT_SCRIPT, {
			streamDelayMs: 20,
			thinkDelayMs: 1000,
		});
		const _nextPreview = computed(() => _chat.nextMessage()?.text ?? null);
		return {
			props: {
				_chat,
				_nextPreview,
				reset(): void {
					this._chat.reset();
				},
				send(event: Event): void {
					event.preventDefault();
					if (!this._chat.nextMessage() || this._chat.isBusy()) {
						return;
					}
					void this._chat.sendNext();
				},
			},
			template: `
				<div class="relative flex w-full max-w-sm flex-col gap-4">
					<div hlmMessageScrollerProvider>
						<div class="relative flex flex-col gap-4">
							<hlm-card class="mx-auto h-[35rem] w-full max-w-sm gap-0">
								<hlm-card-header class="gap-1 border-b">
									<h3 hlmCardTitle>New Chat</h3>
									<p hlmCardDescription>How can I help you today?</p>
									<div hlmCardAction>
										<button
											hlmBtn
											type="button"
											variant="outline"
											size="icon"
											hlmTooltip="Reset"
											aria-label="Reset conversation"
											[disabled]="_chat.isBusy()"
											(click)="reset()"
										>
											<ng-icon name="lucideRotateCw" />
										</button>
									</div>
								</hlm-card-header>

								<div hlmCardContent class="min-h-0 flex-1 overflow-hidden p-0">
									@if (_chat.messages().length === 0) {
										<hlm-empty class="h-full">
											<hlm-empty-header>
												<hlm-empty-media variant="icon">
													<ng-icon name="lucideMessageCircleDashed" />
												</hlm-empty-media>
												<div hlmEmptyTitle>Morning, shadcn!</div>
												<div hlmEmptyDescription>What are we working on today? Press send to start a new conversation</div>
											</hlm-empty-header>
										</hlm-empty>
									} @else {
										<div hlmMessageScroller>
											<div hlmMessageScrollerViewport>
												<div
													hlmMessageScrollerContent
													class="p-(--card-spacing)"
													[attr.aria-busy]="_chat.isBusy() ? 'true' : null"
												>
													@for (message of _chat.messages(); track message.id) {
														<spartan-message-scroller-transcript-row
															[messageId]="message.id"
															[role]="message.role"
															[text]="message.text"
															[scrollAnchor]="message.role === 'user'"
															[animationClass]="
																message.role === 'user'
																	? 'motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 duration-300'
																	: ''
															"
														/>
													}
												</div>
											</div>
											<button hlmMessageScrollerButton></button>
										</div>
									}
								</div>

								<hlm-card-footer class="flex-col gap-2">
									<form class="w-full" (submit)="send($event)">
										<hlm-input-group>
											<div class="h-14 w-full px-3 py-2.5">
												<span
													class="line-clamp-2 opacity-60 data-[status=ready]:opacity-100"
													[attr.data-status]="_chat.status()"
												>
													@if (_nextPreview(); as preview) {
														{{ preview }}
													} @else {
														<span class="text-muted-foreground">No messages queued. Reset the conversation.</span>
													}
												</span>
											</div>
											<hlm-input-group-addon align="block-end" class="pt-1">
												<button
													hlmInputGroupButton
													type="button"
													size="icon-sm"
													variant="outline"
													aria-label="Add files"
													[hlmDropdownMenuTrigger]="attachmentMenu"
													align="start"
													side="top"
												>
													<ng-icon name="lucidePlus" />
												</button>
												<button
													hlmInputGroupButton
													type="submit"
													variant="default"
													size="icon-sm"
													class="ms-auto"
													[disabled]="!_chat.nextMessage() || _chat.isBusy()"
												>
													<ng-icon name="lucideArrowUp" />
													<span class="sr-only">Send</span>
												</button>
											</hlm-input-group-addon>
										</hlm-input-group>
									</form>
								</hlm-card-footer>
							</hlm-card>

							<div class="text-muted-foreground px-0.5 text-center text-xs">
								Demo is read only. Press send to send messages.
							</div>
						</div>
					</div>

					<ng-template #attachmentMenu>
						<hlm-dropdown-menu class="w-44">
							<button hlmDropdownMenuItem>
								<ng-icon name="lucidePaperclip" />
								Add Photos &amp; Files
							</button>
							<div hlmDropdownMenuSeparator></div>
							<button hlmDropdownMenuItem>
								<ng-icon name="lucideImage" />
								Create Image
							</button>
							<button hlmDropdownMenuItem>
								<ng-icon name="lucideTelescope" />
								Deep Research
							</button>
							<button hlmDropdownMenuItem>
								<ng-icon name="lucideGlobe" />
								Web Search
							</button>
						</hlm-dropdown-menu>
					</ng-template>
				</div>
			`,
		};
	},
});

/**
 * Mark the row that should settle near the top of the viewport with `scrollAnchor` . When a new
 * anchor is appended, the viewport moves it near the top and keeps a peek of the previous item
 * above it.
 */
export const AnchoringTurns = meta.story({
	render: () => {
		const _anchorRole = signal<'user' | 'assistant'>('user');
		const _messages = signal<DemoMessage[]>([]);
		const _messageIndex = signal(0);
		const _nextMessage = () => ANCHORING_SCRIPT[_messageIndex()] ?? null;
		return {
			props: {
				_anchorRole,
				_messages,
				_messageIndex,
				_nextMessage,
				onAnchorRoleChange(value: 'user' | 'assistant' | ('user' | 'assistant')[] | null | undefined): void {
					const next = Array.isArray(value) ? value[0] : value;

					if (next === 'user' || next === 'assistant') {
						this._anchorRole.set(next);
					}
				},
				reset(): void {
					this._messages.set([]);
					this._messageIndex.set(0);
				},
				sendNext(): void {
					const next = this._nextMessage();

					if (!next) {
						return;
					}

					this._messages.update((messages) => [...messages, next]);
					this._messageIndex.update((index) => index + 1);
				},
			},
			template: `
				<div class="relative flex w-full max-w-sm flex-col gap-4">
					<hlm-card class="mx-auto h-[35rem] w-full max-w-sm gap-0">
						<hlm-card-header class="border-b">
							<h3 hlmCardTitle>Anchoring Turns</h3>
							<p hlmCardDescription>Choose which role settles near the top edge.</p>
							<div hlmCardAction>
								<button
									hlmBtn
									type="button"
									variant="outline"
									size="icon"
									aria-label="Reset anchored turns"
									[disabled]="_messages().length === 0"
									(click)="reset()"
								>
									<ng-icon name="lucideRotateCw" />
								</button>
							</div>
						</hlm-card-header>

						<div hlmCardContent class="min-h-0 flex-1 overflow-hidden p-0">
							@if (_messages().length === 0) {
								<hlm-empty class="h-full">
									<hlm-empty-header>
										<hlm-empty-media variant="icon">
											<ng-icon name="lucideMessageCircleDashed" />
										</hlm-empty-media>
										<div hlmEmptyTitle>No anchored messages yet</div>
										<div hlmEmptyDescription>Send the first message to see the selected role anchor.</div>
									</hlm-empty-header>
								</hlm-empty>
							} @else {
								<div hlmMessageScrollerProvider>
									<div hlmMessageScroller>
										<div hlmMessageScrollerViewport>
											<div hlmMessageScrollerContent class="p-(--card-spacing)">
												@for (message of _messages(); track message.id) {
													<spartan-message-scroller-transcript-row
														[messageId]="message.id"
														[role]="message.role"
														[text]="message.text"
														[scrollAnchor]="message.role === _anchorRole()"
														userVariant="muted"
														assistantVariant="ghost"
														[animationClass]="
															message.role === 'user'
																? 'motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 duration-300'
																: ''
														"
													/>
												}
											</div>
										</div>
										<button hlmMessageScrollerButton></button>
									</div>
								</div>
							}
						</div>

						<hlm-card-footer>
							<hlm-toggle-group
								type="single"
								[spacing]="2"
								[value]="_anchorRole()"
								(valueChange)="onAnchorRoleChange($event)"
								aria-label="Select scroll anchor role"
							>
								<button hlmToggleGroupItem value="user" aria-label="Anchor user messages">User</button>
								<button hlmToggleGroupItem value="assistant" aria-label="Anchor assistant messages">Assistant</button>
							</hlm-toggle-group>
							<button hlmBtn type="button" size="icon" class="ms-auto" [disabled]="!_nextMessage()" (click)="sendNext()">
								<ng-icon name="lucideArrowUp" />
								<span class="sr-only">Send Message</span>
							</button>
						</hlm-card-footer>
					</hlm-card>

					<div class="text-muted-foreground mx-auto max-w-xs px-0.5 text-center text-xs">
						Toggle the anchor role, then send messages to compare where turns settle.
					</div>
				</div>
			`,
		};
	},
});

/**
 * Anchoring is role-independent. Anchor a marker, handoff event, or any row that starts a
 * meaningful turn — not just user messages.
 */
export const GroupChat = meta.story({
	render: () => {
		type GroupChatItem =
			| {
					id: string;
					type: 'event';
					text: string;
					scrollAnchor?: boolean;
			  }
			| {
					id: string;
					type: 'message';
					sender: string;
					role: 'assistant' | 'participant';
					text: string;
					scrollAnchor?: boolean;
			  };
		const initialItems: GroupChatItem[] = [
			{
				id: 'group-1',
				type: 'message',
				sender: 'Grace',
				role: 'participant',
				text: '@mary, the astrophage line keeps matching Venus energy output. Can you check my math?',
			},
			{
				id: 'group-2',
				type: 'message',
				sender: 'Mary (Agent)',
				role: 'assistant',
				text: 'Yes. Confirmed. The curve points to a microorganism harvesting stellar energy and breeding near carbon dioxide. If @rocky agrees, this is the clue we need.',
			},
			{
				id: 'group-3',
				type: 'message',
				sender: 'Grace',
				role: 'participant',
				text: 'ping @rocky',
				scrollAnchor: true,
			},
		];
		const rockyMarker: GroupChatItem = {
			id: 'group-4',
			type: 'event',
			text: 'Rocky has joined the chat',
			scrollAnchor: true,
		};
		const rockyMessage: GroupChatItem = {
			id: 'group-5',
			type: 'message',
			sender: 'Rocky',
			role: 'participant',
			text: 'Amaze. Astrophage eats light, makes heat, goes to carbon dioxide. Rocky has fuel model. Grace is smart.',
		};
		const _rockyTurn = signal<'idle' | 'marker' | 'message'>('idle');
		const _demoKey = signal(0);
		const _items = computed(() => {
			const rockyTurn = _rockyTurn();

			if (rockyTurn === 'message') {
				return [...initialItems, rockyMarker, rockyMessage];
			}

			if (rockyTurn === 'marker') {
				return [...initialItems, rockyMarker];
			}

			return initialItems;
		});
		const _buttonLabel = computed(() =>
			_rockyTurn() === 'idle' ? 'Add Rocky' : 'Send Message as Rocky',
		);
		const _isComplete = computed(() => _rockyTurn() === 'message');
		return {
			props: {
				_rockyTurn,
				_demoKey,
				_items,
				_buttonLabel,
				_isComplete,
				reset(): void {
					this._rockyTurn.set('idle');
					this._demoKey.update((key) => key + 1);
				},
				advanceRocky(): void {
					this._rockyTurn.update((turn) => (turn === 'idle' ? 'marker' : 'message'));
				},
			},
			template: `
				<div class="relative flex w-full max-w-sm flex-col gap-4">
					<div hlmMessageScrollerProvider>
						<div class="relative flex flex-col gap-4">
							<hlm-card class="mx-auto h-[35rem] w-full max-w-sm gap-0">
								<hlm-card-header class="gap-1 border-b">
									<h3 hlmCardTitle>Group Chat</h3>
									<p hlmCardDescription>
										A group chat with several participants and an assistant. The Marker is marked as a turn.
									</p>
									<div hlmCardAction>
										<button
											hlmBtn
											type="button"
											variant="outline"
											size="icon"
											hlmTooltip="Reset"
											aria-label="Reset conversation"
											[disabled]="_rockyTurn() === 'idle'"
											(click)="reset()"
										>
											<ng-icon name="lucideRotateCw" />
										</button>
									</div>
								</hlm-card-header>

								<div hlmCardContent class="min-h-0 flex-1 overflow-hidden p-0">
									@for (key of [_demoKey()]; track key) {
										<div hlmMessageScroller>
											<div hlmMessageScrollerViewport>
												<div hlmMessageScrollerContent class="p-(--card-spacing)">
													@for (item of _items(); track item.id) {
														@if (item.type === 'message') {
															<div hlmMessageScrollerItem [messageId]="item.id" [scrollAnchor]="item.scrollAnchor ?? false">
																<div hlmMessage [align]="item.sender === 'Grace' ? 'end' : 'start'">
																	<div hlmMessageContent>
																		@if (item.sender !== 'Grace') {
																			<div hlmMessageHeader>{{ item.sender }}</div>
																		}
																		<div
																			hlmBubble
																			[variant]="
																				item.sender === 'Grace'
																					? 'muted'
																					: item.role === 'assistant'
																						? 'ghost'
																						: 'tinted'
																			"
																		>
																			<div hlmBubbleContent>{{ item.text }}</div>
																		</div>
																	</div>
																</div>
															</div>
														} @else {
															<div hlmMessageScrollerItem [messageId]="item.id" [scrollAnchor]="item.scrollAnchor ?? false">
																<div hlmMarker variant="separator">
																	<span hlmMarkerContent>{{ item.text }}</span>
																</div>
															</div>
														}
													}
												</div>
											</div>
											<button hlmMessageScrollerButton></button>
										</div>
									}
								</div>

								<hlm-card-footer class="flex flex-col items-center gap-2 border-t">
									<button
										hlmBtn
										type="button"
										class="w-full"
										variant="secondary"
										[disabled]="_isComplete()"
										(click)="advanceRocky()"
									>
										{{ _buttonLabel() }}
									</button>
									<p class="text-muted-foreground text-xs">
										@if (_rockyTurn() === 'idle') {
											This will create a marker and make it the anchor
										} @else {
											Now send Rocky's reply into the conversation
										}
									</p>
								</hlm-card-footer>
							</hlm-card>

							<div class="text-muted-foreground mx-auto max-w-sm px-0.5 text-center text-xs text-balance">
								When a user joins, a marker is created. scrollAnchor on the marker marks it as the next turn
							</div>
						</div>
					</div>
				</div>
			`,
		};
	},
});

/**
 * `scrollPreviousItemPeek` keeps a slice of the previous item visible above the anchor so the new
 * turn still feels connected to the thread.
 */
export const KeepingContextVisible = meta.story({
	render: () => {
		const DEFAULT_PEEK = 64;
		const _peek = signal(DEFAULT_PEEK);
		const _demoKey = signal(0);
		const _chat = new ScriptedChatRunner(MAIN_CHAT_SCRIPT, {
			streamDelayMs: 35,
			thinkDelayMs: 1000,
			initialCount: 2,
		});
		const _nextPreview = computed(() => _chat.nextMessage()?.text ?? null);
		return {
			props: {
				_peek,
				_demoKey,
				_chat,
				_nextPreview,
				onPeekChange(value: number[]): void {
					this._peek.set(value[0] ?? DEFAULT_PEEK);
				},
				reset(): void {
					this._chat.reset(2);
					this._peek.set(DEFAULT_PEEK);
					this._demoKey.update((key) => key + 1);
				},
				send(event: Event): void {
					event.preventDefault();
					if (!this._chat.nextMessage() || this._chat.isBusy()) {
						return;
					}
					void this._chat.sendNext();
				},
			},
			template: `
				<div class="relative flex w-full max-w-sm flex-col gap-4">
					@for (key of [_demoKey()]; track key) {
						<div hlmMessageScrollerProvider [scrollMargin]="24" [scrollPreviousItemPeek]="_peek()">
							<div class="relative flex flex-col gap-4">
								<hlm-card class="mx-auto h-[35rem] w-full max-w-sm gap-0">
									<hlm-card-header class="gap-1 border-b">
										<h3 hlmCardTitle>Keeping Context Visible</h3>
										<p hlmCardDescription>New turns keep part of the previous reply in view.</p>
										<div hlmCardAction>
											<button
												hlmBtn
												variant="outline"
												size="icon"
												hlmTooltip="Reset"
												aria-label="Reset context example"
												[disabled]="_chat.isBusy()"
												(click)="reset()"
											>
												<ng-icon name="lucideRotateCw" />
											</button>
										</div>
									</hlm-card-header>

									<div hlmCardContent class="flex-1 overflow-hidden p-0">
										<div hlmMessageScroller>
											<div hlmMessageScrollerViewport>
												<div
													hlmMessageScrollerContent
													class="p-(--card-spacing)"
													[attr.aria-busy]="_chat.isBusy() ? 'true' : null"
												>
													@for (message of _chat.messages(); track message.id) {
														<spartan-message-scroller-transcript-row
															[messageId]="message.id"
															[role]="message.role"
															[text]="message.text"
															[scrollAnchor]="message.role === 'user'"
															[animationClass]="
																message.role === 'user'
																	? 'motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 duration-300'
																	: ''
															"
														/>
													}
												</div>
											</div>
											<button hlmMessageScrollerButton></button>
										</div>
									</div>

									<hlm-card-footer class="flex-col gap-2">
										<form class="w-full" (submit)="send($event)">
											<hlm-input-group>
												<div class="h-14 w-full px-3 py-2.5">
													<span
														class="line-clamp-2 opacity-60 data-[status=ready]:opacity-100"
														[attr.data-status]="_chat.status()"
													>
														@if (_nextPreview(); as preview) {
															{{ preview }}
														} @else {
															<span class="text-muted-foreground">No messages queued. Reset the context.</span>
														}
													</span>
												</div>
												<hlm-input-group-addon align="block-end" class="pt-1">
													<button
														hlmInputGroupButton
														type="button"
														size="icon-sm"
														variant="outline"
														aria-label="Add files"
														[hlmDropdownMenuTrigger]="attachmentMenu"
														align="start"
														side="top"
													>
														<ng-icon name="lucidePlus" />
													</button>
													<div class="flex w-28 items-center gap-2">
														<span class="text-muted-foreground text-xs tabular-nums">{{ _peek() }}px</span>
														<hlm-slider
															aria-label="Previous context peek"
															[value]="[_peek()]"
															[min]="64"
															[max]="128"
															[step]="1"
															[disabled]="_chat.isBusy()"
															(valueChange)="onPeekChange($event)"
														/>
													</div>
													<button
														hlmInputGroupButton
														type="submit"
														variant="default"
														size="icon-sm"
														class="ms-auto"
														[disabled]="!_chat.nextMessage() || _chat.isBusy()"
													>
														<ng-icon name="lucideArrowUp" />
														<span class="sr-only">Send</span>
													</button>
												</hlm-input-group-addon>
											</hlm-input-group>
										</form>
									</hlm-card-footer>
								</hlm-card>

								<div class="text-muted-foreground px-0.5 text-center text-xs">
									Adjust the slider and send. Observe the previous message peek
								</div>
							</div>
						</div>
					}

					<ng-template #attachmentMenu>
						<hlm-dropdown-menu class="w-44">
							<button hlmDropdownMenuItem>
								<ng-icon name="lucidePaperclip" />
								Add Photos &amp; Files
							</button>
							<div hlmDropdownMenuSeparator></div>
							<button hlmDropdownMenuItem>
								<ng-icon name="lucideImage" />
								Create Image
							</button>
							<button hlmDropdownMenuItem>
								<ng-icon name="lucideTelescope" />
								Deep Research
							</button>
							<button hlmDropdownMenuItem>
								<ng-icon name="lucideGlobe" />
								Web Search
							</button>
						</hlm-dropdown-menu>
					</ng-template>
				</div>
			`,
		};
	},
});

/**
 * When the reader is at the live edge, `autoScroll` keeps streamed replies in view as they grow.
 * Scrolling away releases the view until the reader returns.
 */
export const FollowingTheLiveEdge = meta.story({
	name: 'Following the Live Edge',
	render: () => {
		const _chat = new ScriptedChatRunner(MAIN_CHAT_SCRIPT, {
			streamDelayMs: 20,
			thinkDelayMs: 1000,
		});
		const _nextPreview = computed(() => _chat.nextMessage()?.text ?? null);
		return {
			props: {
				_chat,
				_nextPreview,
				reset(): void {
					this._chat.reset();
				},
				send(event: Event): void {
					event.preventDefault();
					if (!this._chat.nextMessage() || this._chat.isBusy()) {
						return;
					}
					void this._chat.sendNext();
				},
			},
			template: `
				<div class="relative flex w-full max-w-sm flex-col gap-4">
					<div hlmMessageScrollerProvider autoScroll>
						<hlm-card class="mx-auto h-[35rem] w-full max-w-sm gap-0">
							<hlm-card-header class="gap-1 border-b">
								<h3 hlmCardTitle>Streaming Messages</h3>
								<p hlmCardDescription>Auto-scroll follows the live edge of the conversation.</p>
								<div hlmCardAction>
									<button
										hlmBtn
										variant="outline"
										size="icon"
										hlmTooltip="Reset"
										aria-label="Reset stream"
										[disabled]="_chat.messages().length === 0 || _chat.isBusy()"
										(click)="reset()"
									>
										<ng-icon name="lucideRotateCw" />
									</button>
								</div>
							</hlm-card-header>

							<div hlmCardContent class="min-h-0 flex-1 overflow-hidden p-0">
								@if (_chat.messages().length === 0) {
									<hlm-empty class="h-full">
										<hlm-empty-header>
											<hlm-empty-media variant="icon">
												<ng-icon name="lucideMessageCircleDashed" />
											</hlm-empty-media>
											<div hlmEmptyTitle>Ready to Stream</div>
											<div hlmEmptyDescription>Press send to stream a scripted launch summary.</div>
										</hlm-empty-header>
									</hlm-empty>
								} @else {
									<div hlmMessageScroller>
										<div hlmMessageScrollerViewport>
											<div
												hlmMessageScrollerContent
												class="p-(--card-spacing)"
												[attr.aria-busy]="_chat.isBusy() ? 'true' : null"
											>
												@for (message of _chat.messages(); track message.id) {
													<spartan-message-scroller-transcript-row
														[messageId]="message.id"
														[role]="message.role"
														[text]="message.text"
														[scrollAnchor]="message.role === 'user'"
														[animationClass]="
															message.role === 'user'
																? 'motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 duration-300'
																: ''
														"
													/>
												}
											</div>
										</div>
										<button hlmMessageScrollerButton></button>
									</div>
								}
							</div>

							<hlm-card-footer class="flex-col gap-2">
								<form class="w-full" (submit)="send($event)">
									<hlm-input-group>
										<div class="h-14 w-full px-3 py-2.5">
											<span
												class="line-clamp-2 opacity-60 data-[status=ready]:opacity-100"
												[attr.data-status]="_chat.status()"
											>
												@if (_nextPreview(); as preview) {
													{{ preview }}
												} @else {
													<span class="text-muted-foreground">No messages queued. Reset the stream.</span>
												}
											</span>
										</div>
										<hlm-input-group-addon align="block-end" class="pt-1">
											<button
												hlmInputGroupButton
												type="button"
												size="icon-sm"
												variant="outline"
												aria-label="Add files"
												[hlmDropdownMenuTrigger]="attachmentMenu"
												align="start"
											>
												<ng-icon name="lucidePlus" />
											</button>
											<button
												hlmInputGroupButton
												type="submit"
												variant="default"
												size="icon-sm"
												class="ms-auto"
												[disabled]="!_chat.nextMessage() || _chat.isBusy()"
											>
												<ng-icon name="lucideArrowUp" />
												<span class="sr-only">Send</span>
											</button>
										</hlm-input-group-addon>
									</hlm-input-group>
								</form>
							</hlm-card-footer>
						</hlm-card>

						<div class="text-muted-foreground px-0.5 text-center text-xs">
							Streaming is simulated.
							<code class="text-xs">autoScroll</code>
							is enabled.
						</div>
					</div>

					<ng-template #attachmentMenu>
						<hlm-dropdown-menu class="w-44">
							<button hlmDropdownMenuItem>
								<ng-icon name="lucidePaperclip" />
								Add Photos &amp; Files
							</button>
							<div hlmDropdownMenuSeparator></div>
							<button hlmDropdownMenuItem>
								<ng-icon name="lucideImage" />
								Create Image
							</button>
							<button hlmDropdownMenuItem>
								<ng-icon name="lucideTelescope" />
								Deep Research
							</button>
							<button hlmDropdownMenuItem>
								<ng-icon name="lucideGlobe" />
								Web Search
							</button>
						</hlm-dropdown-menu>
					</ng-template>
				</div>
			`,
		};
	},
});

// It draws components of its own file: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-message-scroller-opening-position-scroller',
	imports: [HlmMessageScrollerImports, MessageScrollerTranscriptRow],
	changeDetection: ChangeDetectionStrategy.OnPush,
	template: `
		<div hlmMessageScroller>
			<div hlmMessageScrollerViewport>
				<div hlmMessageScrollerContent class="p-(--card-spacing)">
					@for (message of _messages; track message.id) {
						<spartan-message-scroller-transcript-row
							[messageId]="message.id"
							[role]="message.role"
							[text]="message.text"
							[scrollAnchor]="message.role === 'user'"
							userVariant="muted"
							assistantVariant="ghost"
						/>
					}
				</div>
			</div>
			<button hlmMessageScrollerButton></button>
		</div>
	`,
})
class MessageScrollerOpeningPositionScroller {
	private readonly _scroller = injectBrnMessageScroller();

	protected readonly _messages = OPENING_POSITION_SCRIPT;

	public readonly position = input.required<'start' | 'end' | 'last-anchor'>();
	public readonly positionKey = input.required<number>();

	constructor() {
		effect((onCleanup) => {
			const position = this.position();
			void this.positionKey();

			if (typeof window === 'undefined') {
				return;
			}

			// Match shadcn's opening-position demo: drive start/end/last-anchor via
			// commands after layout, not defaultScrollPosition (which can fall back to
			// end when it thinks the last turn fits).
			const frame = requestAnimationFrame(() => {
				if (position === 'start') {
					this._scroller.scrollToStart({ behavior: 'auto' });
					return;
				}

				if (position === 'end') {
					this._scroller.scrollToEnd({ behavior: 'auto' });
					return;
				}

				this._scroller.scrollToMessage('open-3', {
					align: 'start',
					behavior: 'auto',
					scrollMargin: 64,
				});
			});

			onCleanup(() => cancelAnimationFrame(frame));
		});
	}
}

@Component({
	selector: 'spartan-message-scroller-opening-position-preview',
	imports: [HlmCardImports, HlmTabsImports, HlmMessageScrollerImports, MessageScrollerOpeningPositionScroller],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'relative flex w-full max-w-sm flex-col gap-4',
	},
	template: `
		<hlm-card class="mx-auto h-[35rem] w-full max-w-sm gap-0">
			<hlm-card-header class="gap-1 border-b">
				<h3 hlmCardTitle>Opening Position</h3>
				<p hlmCardDescription>Choose where a saved transcript opens.</p>
			</hlm-card-header>

			<div hlmCardContent class="min-h-0 flex-1 overflow-hidden p-0">
				<div hlmMessageScrollerProvider>
					<spartan-message-scroller-opening-position-scroller [position]="_position()" [positionKey]="_positionKey()" />
				</div>
			</div>

			<hlm-card-footer class="flex items-center justify-center border-t">
				<hlm-tabs [tab]="_position()" class="w-full" (tabActivated)="onPositionChange($event)">
					<hlm-tabs-list class="w-full">
						<button hlmTabsTrigger="start">start</button>
						<button hlmTabsTrigger="end">end</button>
						<button hlmTabsTrigger="last-anchor">last-anchor</button>
					</hlm-tabs-list>
				</hlm-tabs>
			</hlm-card-footer>
		</hlm-card>

		<div class="text-muted-foreground mx-auto max-w-sm px-0.5 text-center text-xs">
			Toggle the defaultScrollPosition to see where the transcript starts when you open the thread
		</div>
	`,
})
class MessageScrollerOpeningPositionPreview {
	protected readonly _position = signal<'start' | 'end' | 'last-anchor'>('last-anchor');
	protected readonly _positionKey = signal(0);

	protected onPositionChange(value: string): void {
		if (value === 'start' || value === 'end' || value === 'last-anchor') {
			this._position.set(value);
			this._positionKey.update((key) => key + 1);
		}
	}
}

/**
 * Use `defaultScrollPosition` to control where a saved transcript opens — `"last-anchor"` shows
 * the last meaningful turn instead of the absolute bottom.
 */
export const OpeningSavedThreads = meta.story({
	decorators: [moduleMetadata({ imports: [MessageScrollerOpeningPositionPreview] })],
	render: () => ({
		template: `
			<spartan-message-scroller-opening-position-preview />
		`,
	}),
});

/**
 * When older rows are prepended above the current transcript, the viewport preserves the visible
 * row so the reader stays in the same place while history loads above them.
 */
export const LoadingEarlierMessages = meta.story({
	render: () => {
		const INITIAL_VISIBLE_COUNT = 5;
		const _demoKey = signal(0);
		const _visibleCount = signal(INITIAL_VISIBLE_COUNT);
		const _visibleMessages = computed(() => HISTORY_SCRIPT.slice(-_visibleCount()));
		const _canLoadHistory = computed(() => _visibleCount() < HISTORY_SCRIPT.length);
		return {
			props: {
				_demoKey,
				_visibleCount,
				_visibleMessages,
				_canLoadHistory,
				reset(): void {
					this._visibleCount.set(INITIAL_VISIBLE_COUNT);
					this._demoKey.update((key) => key + 1);
				},
				loadHistory(): void {
					if (!this._canLoadHistory()) {
						return;
					}

					this._visibleCount.set(HISTORY_SCRIPT.length);
					toast('History loaded', {
						description: 'Scroll up to see earlier messages.',
					});
				},
			},
			template: `
				<div class="relative flex w-full max-w-sm flex-col gap-4">
					<div hlmMessageScrollerProvider>
						<div class="relative flex flex-col gap-4">
							<hlm-card class="mx-auto h-[35rem] w-full max-w-sm gap-0">
								<hlm-card-header class="gap-1 border-b">
									<h3 hlmCardTitle>Load History</h3>
									<p hlmCardDescription>Prepended messages keep your place.</p>
									<div hlmCardAction>
										<button
											hlmBtn
											type="button"
											variant="outline"
											size="icon"
											hlmTooltip="Reset"
											aria-label="Reset loaded messages"
											[disabled]="_visibleCount() === 5"
											(click)="reset()"
										>
											<ng-icon name="lucideRotateCw" />
										</button>
									</div>
								</hlm-card-header>

								<div hlmCardContent class="flex-1 overflow-hidden p-0">
									@for (key of [_demoKey()]; track key) {
										<div hlmMessageScroller>
											<div hlmMessageScrollerViewport>
												<div hlmMessageScrollerContent class="p-(--card-spacing)">
													@for (message of _visibleMessages(); track message.id) {
														<spartan-message-scroller-transcript-row
															[messageId]="message.id"
															[role]="message.role"
															[text]="message.text"
															userVariant="muted"
															assistantVariant="ghost"
														/>
													}

													<div hlmMessageScrollerItem [scrollAnchor]="false">
														<div hlmMarker variant="separator">
															<span hlmMarkerContent>End of Conversation</span>
														</div>
													</div>
												</div>
											</div>
											<button hlmMessageScrollerButton></button>
										</div>
									}
								</div>

								<hlm-card-footer class="flex flex-col items-center gap-2 border-t">
									<button
										hlmBtn
										type="button"
										class="w-full"
										variant="secondary"
										[disabled]="!_canLoadHistory()"
										(click)="loadHistory()"
									>
										{{ _canLoadHistory() ? 'Load History' : 'History Loaded' }}
									</button>
									<p class="text-muted-foreground text-xs">Restore earlier messages while keeping your place.</p>
								</hlm-card-footer>
							</hlm-card>
						</div>
					</div>

					<div class="text-muted-foreground mx-auto max-w-sm px-0.5 text-center text-xs text-balance">
						Click Load History to load the entire conversation
					</div>
				</div>
			`,
		};
	},
});

/**
 * Animate user rows with transform and opacity while assistant replies stream into regular rows
 * below. Avoid animating height, margin, or padding — those fight the scroller's positioning work.
 */
export const AnimatingNewMessages = meta.story({
	render: () => {
		type AnimationPreset = {
			id: string;
			name: string;
			className: string;
		};
		const ANIMATION_PRESETS: AnimationPreset[] = [
			{
				id: 'fade',
				name: 'Fade',
				className: 'motion-safe:animate-in motion-safe:fade-in duration-200',
			},
			{
				id: 'slide-up',
				name: 'Slide Up',
				className: 'motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 duration-300',
			},
			{
				id: 'slide-side',
				name: 'Slide Side',
				className: 'motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-4 duration-300',
			},
			{
				id: 'pop',
				name: 'Pop',
				className:
					'motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:slide-in-from-bottom-2 origin-bottom-right duration-300',
			},
			{
				id: 'spring-bounce',
				name: 'Spring Bounce',
				className:
					'motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:slide-in-from-bottom-3 duration-500',
			},
			{
				id: 'blur-fade',
				name: 'Blur Fade',
				className: 'motion-safe:animate-in motion-safe:fade-in motion-safe:blur-in duration-300',
			},
			{
				id: 'scale-fade',
				name: 'Scale Fade',
				className: 'motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-300',
			},
		];
		const _presets = ANIMATION_PRESETS;
		const _presetId = signal(ANIMATION_PRESETS[0].id);
		const _chat = new ScriptedChatRunner(ANIMATION_SCRIPT, {
			streamDelayMs: 15,
			thinkDelayMs: 1000,
		});
		const _selectedPreset = computed(
			() => _presets.find((preset) => preset.id === _presetId()) ?? _presets[0],
		);
		const _presetToString = (value: string | null | undefined) =>
			_presets.find((preset) => preset.id === value)?.name ?? '';
		return {
			props: {
				_presets,
				_presetId,
				_chat,
				_selectedPreset,
				_presetToString,
				onPresetChange(value: string | null | undefined): void {
					if (value) {
						this._presetId.set(value);
					}
				},
				reset(): void {
					this._chat.reset();
				},
				sendNext(): void {
					if (!this._chat.nextMessage() || this._chat.isBusy()) {
						return;
					}
					void this._chat.sendNext();
				},
			},
			template: `
				<div class="relative flex w-full max-w-sm flex-col gap-4">
					<div class="relative flex flex-col gap-4">
						<hlm-card class="mx-auto h-[35rem] w-full max-w-sm gap-0">
							<hlm-card-header class="border-b">
								<h3 hlmCardTitle>Animation</h3>
								<p hlmCardDescription>Choose how user messages are animated when they are added to the conversation.</p>
								<div hlmCardAction class="flex items-center gap-2">
									<button
										hlmBtn
										type="button"
										variant="outline"
										size="icon"
										aria-label="Reset animated messages"
										[disabled]="_chat.messages().length === 0 || _chat.isBusy()"
										(click)="reset()"
									>
										<ng-icon name="lucideRotateCw" />
									</button>
								</div>
							</hlm-card-header>

							<div hlmCardContent class="min-h-0 flex-1 overflow-hidden p-0">
								@if (_chat.messages().length === 0) {
									<hlm-empty class="h-full">
										<hlm-empty-header>
											<hlm-empty-media variant="icon">
												<ng-icon name="lucideMessageCircleDashed" />
											</hlm-empty-media>
											<div hlmEmptyTitle>No Messages Yet</div>
											<div hlmEmptyDescription>Click the button below to send the first message.</div>
										</hlm-empty-header>
									</hlm-empty>
								} @else {
									<div hlmMessageScrollerProvider>
										<div hlmMessageScroller>
											<div hlmMessageScrollerViewport>
												<div
													hlmMessageScrollerContent
													class="p-(--card-spacing)"
													[attr.aria-busy]="_chat.isBusy() ? 'true' : null"
												>
													@for (message of _chat.messages(); track message.id) {
														<spartan-message-scroller-transcript-row
															[messageId]="message.id"
															[role]="message.role"
															[text]="message.text"
															[scrollAnchor]="message.role === 'user'"
															userVariant="muted"
															assistantVariant="ghost"
															[animationClass]="message.role === 'user' ? _selectedPreset().className : ''"
														/>
													}
												</div>
											</div>
											<button hlmMessageScrollerButton></button>
										</div>
									</div>
								}
							</div>

							<hlm-card-footer class="border-t">
								<hlm-select [value]="_presetId()" (valueChange)="onPresetChange($event)" [itemToString]="_presetToString">
									<hlm-select-trigger aria-label="Animation preset">
										<hlm-select-value />
									</hlm-select-trigger>
									<hlm-select-content *hlmSelectPortal>
										@for (preset of _presets; track preset.id) {
											<hlm-select-item [value]="preset.id">{{ preset.name }}</hlm-select-item>
										}
									</hlm-select-content>
								</hlm-select>

								<button
									hlmBtn
									type="button"
									size="icon"
									class="ms-auto"
									[disabled]="!_chat.nextMessage() || _chat.isBusy()"
									(click)="sendNext()"
								>
									<ng-icon name="lucideArrowUp" />
									<span class="sr-only">Send Message</span>
								</button>
							</hlm-card-footer>
						</hlm-card>
					</div>

					<div class="text-muted-foreground mx-auto max-w-sm px-0.5 text-center text-xs text-balance">
						Select an animation then click send to see it in action.
					</div>
				</div>
			`,
		};
	},
});

// It draws components of its own file: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-message-scroller-commands-menu',
	imports: [HlmButtonImports, HlmDropdownMenuImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	template: `
		<button hlmBtn type="button" variant="secondary" [hlmDropdownMenuTrigger]="menu" align="end" side="bottom">
			Jump to...
		</button>

		<ng-template #menu>
			<hlm-dropdown-menu class="w-64">
				<div hlmDropdownMenuGroup>
					<div hlmDropdownMenuLabel>Conversations</div>
					@for (message of _userMessages(); track message.id) {
						<button hlmDropdownMenuItem (click)="jumpTo(message.id)">
							<span class="line-clamp-1 min-w-0">{{ _trimMessageText(message.text) }}</span>
						</button>
					}
				</div>
			</hlm-dropdown-menu>
		</ng-template>
	`,
})
class MessageScrollerCommandsMenu {
	private readonly _scroller = injectBrnMessageScroller();

	protected readonly _userMessages = computed(() => COMMANDS_SCRIPT.filter((message) => message.role === 'user'));

	protected readonly _trimMessageText = trimMessageText;

	protected jumpTo(messageId: string): void {
		this._scroller.scrollToMessage(messageId, {
			align: 'start',
			behavior: 'smooth',
		});
	}
}

@Component({
	selector: 'spartan-message-scroller-commands-preview',
	imports: [HlmMessageScrollerImports, HlmCardImports, MessageScrollerTranscriptRow, MessageScrollerCommandsMenu],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'relative flex w-full max-w-sm flex-col gap-4',
	},
	template: `
		<div hlmMessageScrollerProvider defaultScrollPosition="end">
			<div class="relative flex flex-col gap-4">
				<hlm-card class="mx-auto h-[35rem] w-full max-w-sm gap-0">
					<hlm-card-header class="gap-1 border-b">
						<h3 hlmCardTitle>Commands</h3>
						<p hlmCardDescription>Drive the transcript from outside.</p>
						<div hlmCardAction>
							<spartan-message-scroller-commands-menu />
						</div>
					</hlm-card-header>

					<div hlmCardContent class="flex-1 overflow-hidden p-0">
						<div hlmMessageScroller>
							<div hlmMessageScrollerViewport>
								<div hlmMessageScrollerContent class="p-(--card-spacing)">
									@for (message of _messages; track message.id) {
										<spartan-message-scroller-transcript-row
											[messageId]="message.id"
											[role]="message.role"
											[text]="message.text"
											[scrollAnchor]="message.role === 'user'"
											userVariant="muted"
											assistantVariant="ghost"
										/>
									}
								</div>
							</div>
							<button hlmMessageScrollerButton></button>
						</div>
					</div>
				</hlm-card>
			</div>
		</div>

		<div class="text-muted-foreground mx-auto max-w-sm px-0.5 text-center text-xs text-balance">
			Use the controls to jump to any message in the conversation.
		</div>
	`,
})
class MessageScrollerCommandsPreview {
	protected readonly _messages = COMMANDS_SCRIPT;
}

/**
 * Use `injectBrnMessageScroller()` for search results, permalinks, outline items, and toolbar
 * buttons that drive the transcript from outside the message list.
 */
export const JumpingToMessages = meta.story({
	name: 'Jumping to Messages',
	decorators: [moduleMetadata({ imports: [MessageScrollerCommandsPreview] })],
	render: () => ({
		template: `
			<spartan-message-scroller-commands-preview />
		`,
	}),
});

// It draws components of its own file: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-message-scroller-transcript-outline',
	imports: [HlmHoverCardImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	template: `
		<hlm-hover-card>
			<button
				type="button"
				hlmHoverCardTrigger
				align="left"
				[sideOffset]="-28"
				aria-label="Open transcript outline"
				class="focus-visible:ring-ring/50 flex h-9 w-9 flex-col items-center justify-center gap-1 rounded-md transition-colors outline-none focus-visible:ring-3"
			>
				@for (message of _userMessages(); track message.id) {
					<span
						class="bg-muted-foreground/40 data-[current=true]:bg-foreground h-0.5 w-4 rounded-full"
						[attr.data-current]="message.id === _currentAnchorId()"
					></span>
				}
			</button>
			<hlm-hover-card-content *hlmHoverCardPortal class="flex w-64 flex-col gap-1 rounded-2xl p-1">
				@for (message of _userMessages(); track message.id) {
					<button
						type="button"
						class="hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground aria-[current=location]:bg-accent aria-[current=location]:text-accent-foreground flex min-h-7 items-center rounded-xl px-2 py-1.5 text-left text-sm transition-colors outline-none"
						[attr.aria-current]="message.id === _currentAnchorId() ? 'location' : null"
						(click)="jumpTo(message.id)"
					>
						<span class="line-clamp-1 min-w-0">{{ _trimMessageText(message.text) }}</span>
					</button>
				}
			</hlm-hover-card-content>
		</hlm-hover-card>
	`,
})
class MessageScrollerTranscriptOutline {
	private readonly _scroller = injectBrnMessageScroller();
	private readonly _destroyRef = inject(DestroyRef);

	protected readonly _userMessages = computed(() => VISIBILITY_SCRIPT.filter((message) => message.role === 'user'));
	protected readonly _currentAnchorId = computed(() => this._scroller.visibility().currentAnchorId);
	protected readonly _trimMessageText = trimMessageText;

	constructor() {
		this._scroller.observeVisibility();
		this._destroyRef.onDestroy(() => this._scroller.unobserveVisibility());
	}

	protected jumpTo(messageId: string): void {
		this._scroller.scrollToMessage(messageId, {
			align: 'start',
			behavior: 'smooth',
		});
	}
}

@Component({
	selector: 'spartan-message-scroller-visibility-preview',
	imports: [HlmMessageScrollerImports, HlmCardImports, MessageScrollerTranscriptRow, MessageScrollerTranscriptOutline],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'relative flex w-full flex-col gap-4 pe-12',
	},
	template: `
		<div hlmMessageScrollerProvider [scrollMargin]="12">
			<div class="relative mx-auto w-full max-w-sm">
				<hlm-card class="h-[35rem] w-full gap-0">
					<hlm-card-header class="gap-1 border-b">
						<h3 hlmCardTitle>Transcript Outline</h3>
						<p hlmCardDescription>Track the current anchored turn.</p>
					</hlm-card-header>

					<div hlmCardContent class="min-h-0 flex-1 overflow-hidden p-0">
						<div hlmMessageScroller>
							<div hlmMessageScrollerViewport>
								<div hlmMessageScrollerContent class="p-(--card-spacing)">
									@for (message of _messages; track message.id) {
										<spartan-message-scroller-transcript-row
											[messageId]="message.id"
											[role]="message.role"
											[text]="message.text"
											[scrollAnchor]="message.role === 'user'"
											userVariant="muted"
											assistantVariant="ghost"
										/>
									}
								</div>
							</div>
							<button hlmMessageScrollerButton></button>
						</div>
					</div>
				</hlm-card>

				<div class="absolute -end-12 top-1/2 -translate-y-1/2">
					<spartan-message-scroller-transcript-outline />
				</div>
			</div>
		</div>

		<div class="text-muted-foreground mx-auto max-w-sm px-0.5 text-center text-xs">
			Open the outline to jump between anchored turns as you read.
		</div>
	`,
})
class MessageScrollerVisibilityPreview {
	protected readonly _messages = VISIBILITY_SCRIPT;
}

/**
 * Call `observeVisibility()` and read the `visibility` signal to highlight the current anchored
 * turn or build a table of contents.
 */
export const TrackingTheReadersPosition = meta.story({
	name: 'Tracking the Reader\'s Position',
	decorators: [moduleMetadata({ imports: [MessageScrollerVisibilityPreview] })],
	render: () => ({
		template: `
			<spartan-message-scroller-visibility-preview />
		`,
	}),
});

// It draws components of its own file: the story draws the example as the component it is in spartan's docs.
function getScrollStatus({ start, end }: { start: boolean; end: boolean }): string {
	if (start && end) {
		return 'You can scroll both ways.';
	}

	if (end) {
		return 'You are at the top. You can only scroll down.';
	}

	if (start) {
		return 'You are at the bottom. You can only scroll up.';
	}

	return 'All messages fit in the viewport.';
}

@Component({
	selector: 'spartan-message-scroller-scrollable-footer',
	changeDetection: ChangeDetectionStrategy.OnPush,
	template: `
		{{ _status() }}
	`,
})
class MessageScrollerScrollableFooter {
	private readonly _scroller = injectBrnMessageScroller();

	protected readonly _status = computed(() => getScrollStatus(this._scroller.scrollable()));
}

@Component({
	selector: 'spartan-message-scroller-scrollable-preview',
	imports: [HlmMessageScrollerImports, HlmCardImports, MessageScrollerTranscriptRow, MessageScrollerScrollableFooter],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'mx-auto flex w-full max-w-sm flex-col gap-4',
	},
	template: `
		<hlm-card class="h-[35rem] w-full gap-0 overflow-hidden">
			<hlm-card-header class="gap-1 border-b">
				<h3 hlmCardTitle>Scroll Status</h3>
				<p hlmCardDescription>Where the reader can go scroll to based on current scroll position.</p>
			</hlm-card-header>

			<div hlmMessageScrollerProvider defaultScrollPosition="start">
				<div hlmCardContent class="flex-1 overflow-hidden p-0">
					<div hlmMessageScroller>
						<div hlmMessageScrollerViewport>
							<div hlmMessageScrollerContent class="gap-4 p-(--card-spacing)">
								@for (message of _messages; track message.id) {
									<spartan-message-scroller-transcript-row
										[messageId]="message.id"
										[role]="message.role"
										[text]="message.text"
										[scrollAnchor]="message.role === 'user'"
										userVariant="muted"
										assistantVariant="ghost"
									/>
								}
							</div>
						</div>
						<button hlmMessageScrollerButton></button>
					</div>
				</div>

				<hlm-card-footer class="text-muted-foreground justify-center border-t text-center text-sm">
					<spartan-message-scroller-scrollable-footer />
				</hlm-card-footer>
			</div>
		</hlm-card>

		<div class="text-muted-foreground px-0.5 text-center text-xs">Scroll the transcript to see the footer update.</div>
	`,
})
class MessageScrollerScrollablePreview {
	protected readonly _messages = createScrollableScript();
}

/**
 * The `scrollable` signal reports which edges the viewport can still scroll toward. For styling
 * the scroller itself, prefer the `data-scrollable` attribute.
 */
export const ReadingScrollState = meta.story({
	decorators: [moduleMetadata({ imports: [MessageScrollerScrollablePreview] })],
	render: () => ({
		template: `
			<spartan-message-scroller-scrollable-preview />
		`,
	}),
});

import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCheck, lucideChevronDown, lucideInfo } from '@ng-icons/lucide';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmBubble, HlmBubbleImports } from '@spartan-ng/helm/bubble';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmPopoverImports } from '@spartan-ng/helm/popover';
import { HlmTooltipImports } from '@spartan-ng/helm/tooltip';
import { hlmCode } from '@spartan-ng/helm/typography';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/**
 * Displays conversational content in a message bubble. Supports variants, alignment, grouping,
 * reactions, and collapsible content.
 */
const meta = preview.meta({
	title: 'Components/Bubble',
	component: HlmBubble,
	decorators: [
		moduleMetadata({
			imports: [HlmBubbleImports, HlmButton, NgIcon, HlmTooltipImports, HlmPopoverImports],
			providers: [provideIcons({ lucideCheck, lucideChevronDown, lucideInfo })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-8 py-12">
				<div hlmBubble align="end">
					<div hlmBubbleContent>Hey there! what's up?</div>
				</div>

				<div hlmBubbleGroup>
					<div hlmBubble variant="muted">
						<div hlmBubbleContent>Hey! Want to see chat bubbles?</div>
					</div>
					<div hlmBubble variant="muted">
						<div hlmBubbleContent>I can group messages, switch sides, and keep the whole thread easy to scan.</div>
						<div hlmBubbleReactions role="img" aria-label="Reaction: thumbs up">
							<span>👍</span>
						</div>
					</div>
				</div>

				<div hlmBubble align="end">
					<div hlmBubbleContent>Sure. Hit me with your best demo.</div>
				</div>

				<div hlmBubble variant="muted">
					<div hlmBubbleContent>Yes. You are reading a demo that is demoing itself. Very meta. Very on-brand.</div>
					<div hlmBubbleReactions role="img" aria-label="Reactions: thumbs up, fire, eyes, and 2 more">
						<span>👍</span>
						<span>🔥</span>
						<span>👀</span>
						<span>+2</span>
					</div>
				</div>
			</div>
		`,
	}),
});

// It draws components of its own file: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-bubble-variants-preview',
	imports: [HlmBubbleImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'flex w-full max-w-sm flex-col gap-12 py-12',
	},
	template: `
		<div hlmBubble>
			<div hlmBubbleContent>This is the default primary bubble.</div>
		</div>
		<div hlmBubble variant="secondary" align="end">
			<div hlmBubbleContent>This is the secondary variant.</div>
		</div>
		<div hlmBubble variant="muted">
			<div hlmBubbleContent>This one is muted. It uses a lower emphasis color for the chat bubble.</div>
			<div hlmBubbleReactions role="img" aria-label="Reaction: thumbs up">
				<span>👍</span>
			</div>
		</div>
		<div hlmBubble variant="tinted" align="end">
			<div hlmBubbleContent>This one is tinted. The tint is a softer color derived from the primary color.</div>
		</div>
		<div hlmBubble variant="outline">
			<div hlmBubbleContent>We can also use an outlined variant.</div>
		</div>
		<div hlmBubble variant="destructive" align="end">
			<div hlmBubbleContent>Or a destructive variant with a reaction.</div>
			<div hlmBubbleReactions role="img" aria-label="Reaction: fire">
				<span>🔥</span>
			</div>
		</div>
		<div hlmBubble variant="ghost">
			<div hlmBubbleContent class="space-y-4">
				<p>
					Ghost bubbles work for assistant text,
					<strong>markdown</strong>
					, and other content that should not be framed.
				</p>
				<p>
					This is perfect for assistant messages that should not have a frame and can take the full width of the
					container. You can also render
					<code class="${hlmCode}">code</code>
					in it.
				</p>
				<p>Ghost bubbles are full width and can take the full width of the container.</p>
			</div>
		</div>
	`,
})
class BubbleVariantsPreview {}

export const Variants = meta.story({
	decorators: [moduleMetadata({ imports: [BubbleVariantsPreview] })],
	render: () => ({
		template: `
			<spartan-bubble-variants-preview />
		`,
	}),
});

/**
 * Use `align` on `hlmBubble` to align the bubble. For chat UIs, prefer alignment on `Message` .
 */
export const Alignment = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-8 py-12">
				<div hlmBubble variant="muted">
					<div hlmBubbleContent>This bubble is aligned to the start. This is the default alignment.</div>
				</div>
				<div hlmBubble align="end">
					<div hlmBubbleContent>This bubble is aligned to the end. Use this for user messages.</div>
				</div>
			</div>
		`,
	}),
});

/**
 * Use `hlmBubbleGroup` to group consecutive bubbles from the same sender. Set `align` on each
 * `hlmBubble` , not the group.
 */
export const BubbleGroup = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-8 py-12">
				<div hlmBubble variant="muted">
					<div hlmBubbleContent>Can you tell me what's the issue?</div>
				</div>
				<div hlmBubbleGroup>
					<div hlmBubble align="end">
						<div hlmBubbleContent>You tell me!</div>
					</div>
					<div hlmBubble align="end">
						<div hlmBubbleContent>It worked yesterday. You broke it!</div>
					</div>
					<div hlmBubble align="end">
						<div hlmBubbleContent>Find the bug and fix it.</div>
						<div hlmBubbleReactions role="img" aria-label="Reactions: eyes" align="start">
							<span>👀</span>
						</div>
					</div>
				</div>
				<div hlmBubble variant="muted">
					<div hlmBubbleContent>Want me to diff yesterday's you against today's you? It's a bit embarrassing.</div>
				</div>
			</div>
		`,
	}),
});

/** Put `hlmBubbleContent` on a `button` or `a` to make the bubble interactive. */
export const LinksAndButtons = meta.story({
	name: 'Links and Buttons',
	render: () => ({
		props: {
			onForgot(): void {
				toast('You clicked forgot password');
			},
			onSubscription(): void {
				toast('You clicked help with subscription');
			},
			onOther(): void {
				toast('You clicked something else. Talk to a human.');
			},
		},
		template: `
			<div class="flex w-full max-w-sm flex-col gap-8 py-12">
				<div hlmBubble variant="muted">
					<div hlmBubbleContent>How can I help you today?</div>
				</div>
				<div hlmBubbleGroup>
					<div hlmBubble variant="tinted" align="end">
						<button hlmBubbleContent type="button" (click)="onForgot()">I forgot my password</button>
					</div>
					<div hlmBubble variant="tinted" align="end">
						<button hlmBubbleContent type="button" (click)="onSubscription()">I need help with my subscription</button>
					</div>
					<div hlmBubble variant="tinted" align="end">
						<button hlmBubbleContent type="button" (click)="onOther()">Something else. Talk to a human.</button>
					</div>
				</div>
			</div>
		`,
	}),
});

/**
 * Use `hlmBubbleReactions` for emoji reactions or quick actions. Reactions overlap the bubble
 * edge, so leave vertical space between rows.
 */
export const Reactions = meta.story({
	render: () => ({
		props: {
			onYes(): void {
				toast.success('You clicked yes, running command...');
			},
		},
		template: `
			<div class="flex w-full max-w-sm flex-col gap-12 py-12">
				<div hlmBubble variant="muted" align="end">
					<div hlmBubbleContent>I don't need tests, I know my code works.</div>
					<div hlmBubbleReactions align="start" role="img" aria-label="Reactions: thumbs up, surprised">
						<span>👍</span>
						<span>😮</span>
					</div>
				</div>
				<div hlmBubble variant="muted">
					<div hlmBubbleContent>Bold. Fine I'll add some tests. I'll let you know when they're done.</div>
					<div hlmBubbleReactions role="img" aria-label="Reactions: eyes, rocket, and 2 more">
						<span>👀</span>
						<span>🚀</span>
						<span>+2</span>
					</div>
				</div>
				<div hlmBubble variant="default" align="end">
					<div hlmBubbleContent>Tests passed on the first try. All 142 of them. Looking good!</div>
					<div hlmBubbleReactions side="top" align="start" role="img" aria-label="Reactions: party popper, clapping hands">
						<span>🎉</span>
						<span>👏</span>
					</div>
				</div>
				<div hlmBubble variant="destructive">
					<div hlmBubbleContent>Are you sure I can run this command?</div>
					<div hlmBubbleReactions>
						<button hlmBtn variant="ghost" size="xs" (click)="onYes()">Yes, run it</button>
					</div>
				</div>
			</div>
		`,
	}),
});

export const ShowMoreCollapsible = meta.story({
	name: 'Show More / Collapsible',
	render: () => {
		const text = `The accessibility review found two focus states that were visually too subtle in dark mode.

I checked the dialog, menu, and drawer paths because each one renders focusable controls inside a layered surface.

The dialog and drawer are fine. The menu needs the hover and focus tokens split so keyboard focus stays visible when the pointer is not involved.

I also recommend keeping the change in the style file instead of the primitive so the other themes can choose their own focus treatment later.`;
		const previewLength = 180;
		return {
			props: {
				_text: text,
				_isLong: text.length > previewLength,
				_preview: `${text.slice(0, previewLength)}...`,
				_open: signal(false),
			},
			template: `
				<div class="flex w-full max-w-sm flex-col gap-8 py-12">
					<div hlmBubble variant="muted">
						<div hlmBubbleContent>How can I help you today?</div>
					</div>

					<div hlmBubble variant="muted" align="end">
						<div hlmBubbleContent class="whitespace-pre-line">
							<div>{{ _open() || !_isLong ? _text : _preview }}</div>
							<button
								hlmBtn
								variant="link"
								class="text-muted-foreground gap-1 p-0"
								[attr.aria-expanded]="_open()"
								(click)="_open.set(!_open())"
							>
								{{ _open() ? 'Show less' : 'Show more' }}
								<ng-icon name="lucideChevronDown" class="transition-transform" [class.rotate-180]="_open()" />
							</button>
						</div>
					</div>
				</div>
			`,
		};
	},
});

export const Tooltip = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-4 py-12">
				<div hlmBubble variant="secondary">
					<div hlmBubbleContent>Did you remove the stale route?</div>
				</div>
				<div hlmBubble align="end">
					<div hlmBubbleContent>Yes, removed it from the registry.</div>
					<div hlmBubbleReactions>
						<button hlmTooltip="Read on Jan 5, 2026 at 4:32 PM" hlmBtn variant="ghost" size="icon-xs">
							<ng-icon name="lucideCheck" />
						</button>
					</div>
				</div>
			</div>
		`,
	}),
});

export const Popover = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-4 py-12">
				<div hlmBubble align="end">
					<div hlmBubbleContent>Run the build script.</div>
				</div>
				<div hlmBubble variant="destructive">
					<div hlmBubbleContent>Failed to run the command.</div>
					<div hlmBubbleReactions>
						<hlm-popover sideOffset="5">
							<button
								hlmPopoverTrigger
								hlmBtn
								variant="ghost"
								size="icon-xs"
								aria-label="Show error details"
								class="aria-expanded:text-destructive"
							>
								<ng-icon name="lucideInfo" />
							</button>
							<hlm-popover-content *hlmPopoverPortal="let ctx" class="w-72">
								<hlm-popover-header>
									<div hlmPopoverTitle>Command failed with exit code 1</div>
									<p hlmPopoverDescription>ENOENT: no such file or directory, open pnpm-lock.yaml</p>
								</hlm-popover-header>
							</hlm-popover-content>
						</hlm-popover>
					</div>
				</div>
			</div>
		`,
	}),
});

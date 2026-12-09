import { NgIcon, provideIcons } from '@ng-icons/core';
import {
	lucideCopy,
	lucideDownload,
	lucideFileText,
	lucideRefreshCcw,
	lucideThumbsDown,
	lucideThumbsUp,
} from '@ng-icons/lucide';
import { HlmAttachmentImports } from '@spartan-ng/helm/attachment';
import { HlmAvatarImports } from '@spartan-ng/helm/avatar';
import { HlmBubbleImports } from '@spartan-ng/helm/bubble';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmMarkerImports } from '@spartan-ng/helm/marker';
import { HlmMessage, HlmMessageImports } from '@spartan-ng/helm/message';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/**
 * Displays a message in a conversation, with optional avatar, header, footer, and alignment.
 */
const meta = preview.meta({
	title: 'Components/Message',
	component: HlmMessage,
	decorators: [
		moduleMetadata({
			imports: [
				HlmMessageImports,
				HlmBubbleImports,
				HlmAvatarImports,
				HlmMarkerImports,
				HlmButton,
				NgIcon,
				HlmAttachmentImports,
			],
			providers: [
				provideIcons({ lucideCopy,
				lucideDownload,
				lucideFileText,
				lucideRefreshCcw,
				lucideThumbsDown,
				lucideThumbsUp }),
			],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-6 py-12">
				<div hlmMessage align="end">
					<div hlmMessageAvatar>
						<hlm-avatar>
							<img hlmAvatarImage src="/assets/avatar.png" alt="@me" class="grayscale" />
							<span hlmAvatarFallback>ME</span>
						</hlm-avatar>
					</div>
					<div hlmMessageContent>
						<div hlmBubble>
							<div hlmBubbleContent>Deploying to prod real quick.</div>
						</div>
					</div>
				</div>

				<div hlmMessage>
					<div hlmMessageAvatar>
						<hlm-avatar>
							<img hlmAvatarImage src="https://github.com/spartan-ng.png" alt="@spartan-ng" class="grayscale" />
							<span hlmAvatarFallback>R</span>
						</hlm-avatar>
					</div>
					<div hlmMessageContent>
						<div hlmBubble variant="muted">
							<div hlmBubbleContent>It's 4:55 PM. On a Friday.</div>
						</div>
					</div>
				</div>

				<div hlmMessage align="end">
					<div hlmMessageAvatar>
						<hlm-avatar>
							<img hlmAvatarImage src="/assets/avatar.png" alt="@me" class="grayscale" />
							<span hlmAvatarFallback>ME</span>
						</hlm-avatar>
					</div>
					<div hlmMessageContent>
						<div hlmBubble>
							<div hlmBubbleContent>It's a one-line change.</div>
						</div>
						<div hlmMessageFooter>Delivered</div>
					</div>
				</div>

				<div hlmMessage>
					<div hlmMessageAvatar>
						<hlm-avatar>
							<img hlmAvatarImage src="https://github.com/spartan-ng.png" alt="@spartan-ng" class="grayscale" />
							<span hlmAvatarFallback>R</span>
						</hlm-avatar>
					</div>
					<div hlmMessageContent>
						<div hlmBubbleGroup>
							<div hlmBubble variant="muted">
								<div hlmBubbleContent>It's always a one-line change 😭.</div>
							</div>
							<div hlmBubble variant="muted">
								<div hlmBubbleContent>Alright, let me take a look.</div>
								<div hlmBubbleReactions aria-label="Reactions: thumbs up">
									<span>👍</span>
								</div>
							</div>
						</div>
					</div>
				</div>

				<div hlmMarker role="status">
					<span hlmMarkerContent class="shimmer">
						<span class="font-medium">Spartan</span>
						is typing...
					</span>
				</div>
			</div>
		`,
	}),
});

/**
 * Use `hlmMessageAvatar` to render an avatar next to the message. Set `align="end"` to flip the
 * row.
 */
export const Avatar = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-6 py-12">
				<div hlmMessage>
					<div hlmMessageAvatar>
						<hlm-avatar>
							<img hlmAvatarImage src="https://github.com/spartan-ng.png" alt="@spartan-ng" class="grayscale" />
							<span hlmAvatarFallback>R</span>
						</hlm-avatar>
					</div>
					<div hlmMessageContent>
						<div hlmBubble variant="muted">
							<div hlmBubbleContent>The build failed during dependency installation.</div>
						</div>
					</div>
				</div>

				<div hlmMessage align="end">
					<div hlmMessageAvatar>
						<hlm-avatar>
							<img hlmAvatarImage src="/assets/avatar.png" alt="@me" class="grayscale" />
							<span hlmAvatarFallback>ME</span>
						</hlm-avatar>
					</div>
					<div hlmMessageContent>
						<div hlmBubble>
							<div hlmBubbleContent>Can you share the exact error?</div>
						</div>
					</div>
				</div>

				<div hlmMessage>
					<div hlmMessageAvatar>
						<hlm-avatar>
							<img hlmAvatarImage src="https://github.com/spartan-ng.png" alt="@spartan-ng" class="grayscale" />
							<span hlmAvatarFallback>R</span>
						</hlm-avatar>
					</div>
					<div hlmMessageContent>
						<div hlmBubbleGroup>
							<div hlmBubble variant="muted">
								<div hlmBubbleContent>Here's the error from the logs</div>
							</div>
							<div hlmBubble variant="muted">
								<div hlmBubbleContent>
									Something went wrong with the build. The libraries are not installed correctly. Try running the build
									again.
								</div>
							</div>
						</div>
					</div>
				</div>
			</div>
		`,
	}),
});

/**
 * Use `hlmMessageGroup` to stack consecutive messages from the same sender. Render an empty avatar
 * slot on earlier messages to keep alignment.
 */
export const Group = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-6 py-12">
				<div hlmMessageGroup>
					<div hlmMessage>
						<div hlmMessageAvatar></div>
						<div hlmMessageContent>
							<div hlmBubble variant="muted">
								<div hlmBubbleContent>I checked the registry addresses.</div>
							</div>
						</div>
					</div>
					<div hlmMessage>
						<div hlmMessageAvatar>
							<hlm-avatar>
								<img hlmAvatarImage src="https://github.com/spartan-ng.png" alt="@spartan-ng" class="grayscale" />
								<span hlmAvatarFallback>CN</span>
							</hlm-avatar>
						</div>
						<div hlmMessageContent>
							<div hlmBubble variant="muted">
								<div hlmBubbleContent>The component and example JSON now live under the UI registry.</div>
							</div>
						</div>
					</div>
				</div>
			</div>
		`,
	}),
});

/**
 * Use `hlmMessageHeader` for a sender name and `hlmMessageFooter` for metadata such as delivery
 * status.
 */
export const HeaderAndFooter = meta.story({
	name: 'Header and Footer',
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-8 py-12">
				<div hlmMessage>
					<div hlmMessageContent>
						<div hlmMessageHeader>Olivia</div>
						<div hlmBubble variant="muted">
							<div hlmBubbleContent>I already checked the logs.</div>
						</div>
					</div>
				</div>

				<div hlmMessage align="end">
					<div hlmMessageContent>
						<div hlmBubble>
							<div hlmBubbleContent>Send the report to the team. Ping &#64;spartan if you need help.</div>
						</div>
						<div hlmMessageFooter>
							<div>
								Read
								<span class="font-normal">Yesterday</span>
							</div>
						</div>
					</div>
				</div>
			</div>
		`,
	}),
});

/**
 * Place message-level actions in `hlmMessageFooter` , such as copy, retry, or feedback buttons.
 */
export const Actions = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-8 py-12">
				<div hlmMessage>
					<div hlmMessageContent>
						<div hlmBubble variant="muted">
							<div hlmBubbleContent>The install failure is coming from the workspace package.</div>
						</div>
						<div hlmMessageFooter>
							<button hlmBtn variant="ghost" size="icon" aria-label="Copy" title="Copy">
								<ng-icon name="lucideCopy" />
							</button>
							<button hlmBtn variant="ghost" size="icon" aria-label="Like" title="Like">
								<ng-icon name="lucideThumbsUp" />
							</button>
							<button hlmBtn variant="ghost" size="icon" aria-label="Dislike" title="Dislike">
								<ng-icon name="lucideThumbsDown" />
							</button>
						</div>
					</div>
				</div>

				<div hlmMessage align="end">
					<div hlmMessageContent>
						<div hlmBubble>
							<div hlmBubbleContent>Okay drop me a link. Taking a look...</div>
						</div>
						<div hlmMessageFooter class="gap-2">
							<span class="text-destructive font-normal">Failed to send</span>
							<button hlmBtn variant="ghost" size="icon-xs" title="Retry" aria-label="Retry">
								<ng-icon name="lucideRefreshCcw" />
							</button>
						</div>
					</div>
				</div>
			</div>
		`,
	}),
});

/** Compose `Attachment` inside `hlmMessageContent` alongside bubbles. */
export const Attachment = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-8 py-12">
				<div hlmMessage align="end">
					<div hlmMessageContent>
						<div hlmAttachment orientation="vertical">
							<div hlmAttachmentMedia variant="image">
								<img
									src="https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&auto=format&fit=crop&q=80"
									alt="Workspace"
								/>
							</div>
						</div>
						<div hlmBubble>
							<div hlmBubbleContent>Here's the image. Can you add it to the PDF? Use it for the cover page.</div>
						</div>
					</div>
				</div>

				<div hlmMessage>
					<div hlmMessageContent>
						<div hlmBubble variant="muted">
							<div hlmBubbleContent>Done. Here's the PDF with the image added as the cover page.</div>
						</div>
						<div hlmAttachment>
							<div hlmAttachmentMedia>
								<ng-icon name="lucideFileText" />
							</div>
							<div hlmAttachmentContent>
								<span hlmAttachmentTitle>sales-dashboard.pdf</span>
								<span hlmAttachmentDescription>PDF · 2.4 MB</span>
							</div>
							<div hlmAttachmentActions>
								<button
									hlmAttachmentAction
									type="button"
									title="Download"
									aria-label="Download"
									size="icon-sm"
									variant="secondary"
								>
									<ng-icon name="lucideDownload" />
								</button>
							</div>
						</div>
					</div>
				</div>

				<div hlmMessage align="end">
					<div hlmMessageContent>
						<div hlmBubble>
							<div hlmBubbleContent>Thanks. Looks good.</div>
						</div>
					</div>
				</div>
			</div>
		`,
	}),
});

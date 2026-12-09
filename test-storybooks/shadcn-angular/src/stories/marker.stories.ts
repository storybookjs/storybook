import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideBookOpenCheck, lucideFileText, lucideGitBranch, lucideRotateCcw, lucideSearch } from '@ng-icons/lucide';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmMarker, HlmMarkerImports } from '@spartan-ng/helm/marker';
import { HlmSpinner } from '@spartan-ng/helm/spinner';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Displays status updates, system notes, and labeled separators in a conversation. */
const meta = preview.meta({
	title: 'Components/Marker',
	component: HlmMarker,
	decorators: [
		moduleMetadata({
			imports: [HlmMarkerImports, HlmSpinner, NgIcon],
			providers: [
				provideIcons({ lucideBookOpenCheck,
				lucideFileText,
				lucideGitBranch,
				lucideRotateCcw,
				lucideSearch }),
			],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-8 py-12">
				<div hlmMarker>
					<span hlmMarkerIcon>
						<ng-icon name="lucideGitBranch" />
					</span>
					<span hlmMarkerContent>Switched to a new branch</span>
				</div>
				<div hlmMarker role="status">
					<span hlmMarkerIcon>
						<hlm-spinner />
					</span>
					<span hlmMarkerContent class="shimmer">Thinking...</span>
				</div>
				<div hlmMarker variant="separator">
					<span hlmMarkerContent>Conversation compacted</span>
				</div>
				<div hlmMarker>
					<span hlmMarkerIcon>
						<ng-icon name="lucideSearch" />
					</span>
					<span hlmMarkerContent>Explored 4 files</span>
				</div>
			</div>
		`,
	}),
});

export const Variants = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-8 py-12">
				<div hlmMarker>
					<span hlmMarkerContent>A default marker for inline notes.</span>
				</div>
				<div hlmMarker variant="separator">
					<span hlmMarkerContent>A separator marker</span>
				</div>
				<div hlmMarker variant="border">
					<span hlmMarkerContent>A border marker for row boundaries.</span>
				</div>
			</div>
		`,
	}),
});

export const Status = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-8 py-12">
				<div hlmMarker role="status">
					<span hlmMarkerIcon>
						<hlm-spinner />
					</span>
					<span hlmMarkerContent>Compacting conversation</span>
				</div>
				<div hlmMarker variant="separator" role="status">
					<span hlmMarkerIcon>
						<hlm-spinner />
					</span>
					<span hlmMarkerContent>Running tests</span>
				</div>
			</div>
		`,
	}),
});

export const Shimmer = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-8 py-12">
				<div hlmMarker role="status">
					<span hlmMarkerContent class="shimmer">Thinking...</span>
				</div>
				<div hlmMarker variant="separator" role="status">
					<span hlmMarkerContent class="shimmer">Reading 4 files</span>
				</div>
			</div>
		`,
	}),
});

export const Separator = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-8 py-12">
				<div hlmMarker variant="separator">
					<span hlmMarkerContent>Today</span>
				</div>
				<div hlmMarker variant="separator">
					<span hlmMarkerContent>Worked for 42s</span>
				</div>
				<div hlmMarker variant="separator">
					<span hlmMarkerContent>Conversation compacted</span>
				</div>
			</div>
		`,
	}),
});

export const Border = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-3 py-12">
				<div hlmMarker variant="border">
					<span hlmMarkerIcon>
						<ng-icon name="lucideGitBranch" />
					</span>
					<span hlmMarkerContent>Switched to release-candidate</span>
				</div>
				<div hlmMarker variant="border">
					<span hlmMarkerIcon>
						<ng-icon name="lucideSearch" />
					</span>
					<span hlmMarkerContent>Reviewed 8 related files</span>
				</div>
				<div hlmMarker variant="border">
					<span hlmMarkerIcon>
						<ng-icon name="lucideFileText" />
					</span>
					<span hlmMarkerContent>Opened implementation notes</span>
				</div>
			</div>
		`,
	}),
});

export const WithIcon = meta.story({
	render: () => ({
		template: `
			<div class="flex w-full max-w-sm flex-col gap-12 py-12">
				<div hlmMarker>
					<span hlmMarkerIcon>
						<ng-icon name="lucideGitBranch" />
					</span>
					<span hlmMarkerContent>Switched to a new branch</span>
				</div>
				<div hlmMarker variant="separator">
					<span hlmMarkerIcon>
						<ng-icon name="lucideSearch" />
					</span>
					<span hlmMarkerContent>Explored 4 files</span>
				</div>
				<div hlmMarker class="flex-col">
					<span hlmMarkerIcon>
						<ng-icon name="lucideBookOpenCheck" />
					</span>
					<span hlmMarkerContent>Syncing completed</span>
				</div>
			</div>
		`,
	}),
});

/** Put `hlmMarker` on an `a` or `button` for interactive markers. */
export const LinksAndButtons = meta.story({
	name: 'Links and Buttons',
	render: () => ({
		props: {
			onRevert(): void {
				toast('You clicked the revert button');
			},
		},
		template: `
			<div class="flex w-full max-w-sm flex-col gap-8 py-12">
				<a hlmMarker href="#examples__links_and_buttons">
					<span hlmMarkerIcon>
						<ng-icon name="lucideGitBranch" />
					</span>
					<span hlmMarkerContent>View the pull request</span>
				</a>
				<button hlmMarker type="button" class="hover:text-foreground transition-colors" (click)="onRevert()">
					<span hlmMarkerIcon>
						<ng-icon name="lucideRotateCcw" />
					</span>
					<span hlmMarkerContent>Revert this change</span>
				</button>
			</div>
		`,
	}),
});

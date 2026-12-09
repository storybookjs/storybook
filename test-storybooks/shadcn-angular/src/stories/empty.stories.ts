import { NgIcon, provideIcons } from '@ng-icons/core';
import {
	lucideArrowUpRight,
	lucideBell,
	lucideCloud,
	lucideFolderCode,
	lucideMessageCircle,
	lucidePlus,
	lucideRefreshCcw,
	lucideSearch,
} from '@ng-icons/lucide';
import { HlmAvatarImports } from '@spartan-ng/helm/avatar';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmEmpty, HlmEmptyImports } from '@spartan-ng/helm/empty';
import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { HlmKbdImports } from '@spartan-ng/helm/kbd';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Use the Empty component to display a empty state. */
const meta = preview.meta({
	title: 'Components/Empty',
	component: HlmEmpty,
	decorators: [
		moduleMetadata({
			imports: [NgIcon, HlmButton, HlmEmptyImports, HlmAvatarImports, HlmInputGroupImports, HlmKbdImports],
			providers: [
				provideIcons({ lucideArrowUpRight,
				lucideBell,
				lucideCloud,
				lucideFolderCode,
				lucideMessageCircle,
				lucidePlus,
				lucideRefreshCcw,
				lucideSearch }),
			],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<hlm-empty>
				<hlm-empty-header>
					<hlm-empty-media variant="icon">
						<ng-icon name="lucideFolderCode" />
					</hlm-empty-media>
					<div hlmEmptyTitle>No Projects Yet</div>
					<div hlmEmptyDescription>
						You haven&apos;t created any projects yet. Get started by creating your first project.
					</div>
				</hlm-empty-header>
				<hlm-empty-content class="flex-row justify-center gap-2">
					<button hlmBtn>Create Project</button>
					<button hlmBtn variant="outline">Import Project</button>
				</hlm-empty-content>
				<a href="#" hlmBtn class="text-muted-foreground" variant="link" size="sm">
					Learn More
					<ng-icon name="lucideArrowUpRight" />
				</a>
			</hlm-empty>
		`,
	}),
});

/** Use the `border` utility class to create a outline empty state. */
export const Outline = meta.story({
	render: () => ({
		template: `
			<div hlmEmpty class="border border-dashed">
				<div hlmEmptyHeader>
					<div hlmEmptyMedia variant="icon">
						<ng-icon name="lucideCloud" />
					</div>
					<div hlmEmptyTitle>Cloud Storage Empty</div>
					<div hlmEmptyDescription>Upload files to your cloud storage to access them anywhere.</div>
				</div>
				<div hlmEmptyContent>
					<button hlmBtn variant="outline">Upload Files</button>
				</div>
			</div>
		`,
	}),
});

/** Use the `bg-*` and `bg-gradient-*` utilities to add a background to the empty state. */
export const Background = meta.story({
	render: () => ({
		template: `
			<div hlmEmpty class="from-muted/50 to-background h-full w-full bg-gradient-to-b from-30%">
				<div hlmEmptyHeader>
					<div hlmEmptyMedia variant="icon">
						<ng-icon name="lucideBell" />
					</div>
					<div hlmEmptyTitle>No notifications</div>
					<div hlmEmptyDescription>You're all caught up. New notifications will appear here.</div>
				</div>
				<div hlmEmptyContent>
					<button hlmBtn variant="outline">
						<ng-icon name="lucideRefreshCcw" />
						Refresh
					</button>
				</div>
			</div>
		`,
	}),
});

/** Use the `EmptyMedia` component to display an avatar in the empty state. */
export const Avatar = meta.story({
	render: () => ({
		template: `
			<div hlmEmpty>
				<div hlmEmptyHeader>
					<div hlmEmptyMedia>
						<hlm-avatar class="size-12">
							<img src="/assets/avatar.png" alt="spartan logo. Resembling a spartanic shield" hlmAvatarImage />
							<span class="bg-[#FD005B] text-white" hlmAvatarFallback>RG</span>
						</hlm-avatar>
					</div>
					<div hlmEmptyTitle>User Offline</div>
					<div hlmEmptyDescription>
						This user is currently offline. You can leave a message to notify them or try again later.
					</div>
				</div>
				<div hlmEmptyContent>
					<button hlmBtn size="sm">
						<ng-icon name="lucideMessageCircle" />
						Leave message
					</button>
				</div>
			</div>
		`,
	}),
});

/** Use the `EmptyMedia` component to display an avatar group in the empty state. */
export const AvatarGroup = meta.story({
	render: () => ({
		template: `
			<div hlmEmpty>
				<div hlmEmptyHeader>
					<div hlmEmptyMedia>
						<div
							class="[&>hlm-avatar]:ring-background flex -space-x-2 [&>hlm-avatar]:size-12 [&>hlm-avatar]:ring-2 [&>hlm-avatar]:grayscale"
						>
							<hlm-avatar class="size-12">
								<img src="https://picsum.photos/1000/800?grayscale&random=1" alt="avatar 1" hlmAvatarImage />
								<span class="bg-[#FD005B] text-white" hlmAvatarFallback>A1</span>
							</hlm-avatar>
							<hlm-avatar class="size-12">
								<img src="https://picsum.photos/1000/800?grayscale&random=2" alt="avatar 2" hlmAvatarImage />
								<span class="bg-[#FD005B] text-white" hlmAvatarFallback>A2</span>
							</hlm-avatar>
							<hlm-avatar class="size-12">
								<img src="https://picsum.photos/1000/800?grayscale&random=3" alt="avatar 3" hlmAvatarImage />
								<span class="bg-[#FD005B] text-white" hlmAvatarFallback>A3</span>
							</hlm-avatar>
						</div>
					</div>
					<div hlmEmptyTitle>No Team Members</div>
					<div hlmEmptyDescription>Invite your team to collaborate on this project.</div>
				</div>
				<div hlmEmptyContent>
					<button hlmBtn size="sm">
						<ng-icon name="lucidePlus" />
						Invite Members
					</button>
				</div>
			</div>
		`,
	}),
});

/** You can add an `InputGroup` component to the `EmptyContent` component. */
export const InputGroup = meta.story({
	render: () => ({
		template: `
			<hlm-empty>
				<hlm-empty-header>
					<div hlmEmptyTitle>404 - Not Found</div>
					<div hlmEmptyDescription>The page you're looking for doesn't exist. Try searching for what you need below.</div>
				</hlm-empty-header>
				<hlm-empty-content>
					<hlm-input-group class="sm:w-3/4">
						<input hlmInputGroupInput placeholder="Try searching for pages..." />
						<hlm-input-group-addon>
							<ng-icon name="lucideSearch" />
						</hlm-input-group-addon>
						<hlm-input-group-addon align="inline-end">
							<kbd hlmKbd>/</kbd>
						</hlm-input-group-addon>
					</hlm-input-group>
					<div hlmEmptyDescription>
						Need help?
						<a href="#">Contact Support</a>
					</div>
				</hlm-empty-content>
			</hlm-empty>
		`,
	}),
});

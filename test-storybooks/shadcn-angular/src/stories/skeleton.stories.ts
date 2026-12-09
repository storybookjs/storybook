import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmSkeleton, HlmSkeletonImports } from '@spartan-ng/helm/skeleton';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Use to show a placeholder while content is loading. */
const meta = preview.meta({
	title: 'Components/Skeleton',
	component: HlmSkeleton,
	decorators: [
		moduleMetadata({ imports: [HlmSkeletonImports, HlmCardImports] }),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="flex items-center gap-4">
				<hlm-skeleton class="size-12 rounded-full" />
				<div class="space-y-2">
					<hlm-skeleton class="h-4 w-[250px]" />
					<hlm-skeleton class="h-4 w-[200px]" />
				</div>
			</div>
		`,
	}),
});

export const Avatar = meta.story({
	render: () => ({
		template: `
			<div class="flex w-fit items-center gap-4">
				<hlm-skeleton class="size-10 shrink-0 rounded-full" />
				<div class="grid gap-2">
					<hlm-skeleton class="h-4 w-[150px]" />
					<hlm-skeleton class="h-4 w-[100px]" />
				</div>
			</div>
		`,
	}),
});

export const Card = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-xs">
				<hlm-card class="w-full max-w-xs">
					<hlm-card-header>
						<hlm-skeleton class="h-4 w-2/3" />
						<hlm-skeleton class="h-4 w-1/2" />
					</hlm-card-header>
					<div hlmCardContent>
						<hlm-skeleton class="aspect-video w-full" />
					</div>
				</hlm-card>
			</div>
		`,
	}),
});

export const Text = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-xs">
				<div class="flex w-full max-w-xs flex-col gap-2">
					<hlm-skeleton class="h-4 w-full" />
					<hlm-skeleton class="h-4 w-full" />
					<hlm-skeleton class="h-4 w-3/4" />
				</div>
			</div>
		`,
	}),
});

export const Form = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-xs">
				<div class="flex w-full max-w-xs flex-col gap-7">
					<div class="flex flex-col gap-3">
						<hlm-skeleton class="h-4 w-20" />
						<hlm-skeleton class="h-8 w-full" />
					</div>
					<div class="flex flex-col gap-3">
						<hlm-skeleton class="h-4 w-24" />
						<hlm-skeleton class="h-8 w-full" />
					</div>
					<hlm-skeleton class="h-8 w-24" />
				</div>
			</div>
		`,
	}),
});

export const Table = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-xs">
				<div class="flex w-full max-w-sm flex-col gap-2">
					<div class="flex gap-4">
						<hlm-skeleton class="h-4 flex-1" />
						<hlm-skeleton class="h-4 w-24" />
						<hlm-skeleton class="h-4 w-20" />
					</div>
					<div class="flex gap-4">
						<hlm-skeleton class="h-4 flex-1" />
						<hlm-skeleton class="h-4 w-24" />
						<hlm-skeleton class="h-4 w-20" />
					</div>
					<div class="flex gap-4">
						<hlm-skeleton class="h-4 flex-1" />
						<hlm-skeleton class="h-4 w-24" />
						<hlm-skeleton class="h-4 w-20" />
					</div>
					<div class="flex gap-4">
						<hlm-skeleton class="h-4 flex-1" />
						<hlm-skeleton class="h-4 w-24" />
						<hlm-skeleton class="h-4 w-20" />
					</div>
					<div class="flex gap-4">
						<hlm-skeleton class="h-4 flex-1" />
						<hlm-skeleton class="h-4 w-24" />
						<hlm-skeleton class="h-4 w-20" />
					</div>
				</div>
			</div>
		`,
	}),
});

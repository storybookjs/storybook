import { signal } from '@angular/core';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmResizableGroup, HlmResizableImports } from '@spartan-ng/helm/resizable';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** A group of resizable horizontal and vertical panels. */
const meta = preview.meta({
	title: 'Components/Resizable',
	component: HlmResizableGroup,
	decorators: [
		moduleMetadata({ imports: [HlmResizableImports, HlmButton] }),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="min-w-xs">
				<hlm-resizable-group class="max-w-md rounded-lg border">
					<hlm-resizable-panel defaultSize="50">
						<div class="flex h-[200px] items-center justify-center p-6">
							<span class="font-semibold">One</span>
						</div>
					</hlm-resizable-panel>
					<hlm-resizable-handle withHandle />
					<hlm-resizable-panel defaultSize="50">
						<hlm-resizable-group direction="vertical">
							<hlm-resizable-panel defaultSize="25">
								<div class="flex h-full items-center justify-center p-6">
									<span class="font-semibold">Two</span>
								</div>
							</hlm-resizable-panel>
							<hlm-resizable-handle withHandle />
							<hlm-resizable-panel defaultSize="75">
								<div class="flex h-full items-center justify-center p-6">
									<span class="font-semibold">Three</span>
								</div>
							</hlm-resizable-panel>
						</hlm-resizable-group>
					</hlm-resizable-panel>
				</hlm-resizable-group>
			</div>
		`,
	}),
});

/** Use the `direction` prop to set the direction of the resizable panels. */
export const Vertical = meta.story({
	render: () => ({
		template: `
			<div class="min-w-xs">
				<hlm-resizable-group class="min-h-[200px] max-w-sm rounded-lg border" direction="vertical">
					<hlm-resizable-panel defaultSize="25">
						<div class="flex h-full items-center justify-center p-6">
							<span class="font-semibold">Header</span>
						</div>
					</hlm-resizable-panel>
					<hlm-resizable-handle />
					<hlm-resizable-panel defaultSize="75">
						<div class="flex h-full items-center justify-center p-6">
							<span class="font-semibold">Content</span>
						</div>
					</hlm-resizable-panel>
				</hlm-resizable-group>
			</div>
		`,
	}),
});

/**
 * You can set or hide the handle by using the `withHandle` prop on the `hlm-resizable-handle`
 * component.
 */
export const Handle = meta.story({
	render: () => ({
		template: `
			<hlm-resizable-group class="min-h-[200px] max-w-md rounded-lg border md:min-w-[450px]">
				<hlm-resizable-panel defaultSize="25">
					<div class="flex h-full items-center justify-center p-6">
						<span class="font-semibold">Sidebar</span>
					</div>
				</hlm-resizable-panel>
				<hlm-resizable-handle withHandle />
				<hlm-resizable-panel defaultSize="75">
					<div class="flex h-full items-center justify-center p-6">
						<span class="font-semibold">Content</span>
					</div>
				</hlm-resizable-panel>
			</hlm-resizable-group>
		`,
	}),
});

/** Panels can be added or removed after the resizable group has rendered. */
export const DynamicPanels = meta.story({
	name: 'Dynamic panels',
	render: () => ({
		props: {
			showPanel: signal(false),
			layout: signal([40, 60]),
		},
		template: `
			<div class="flex flex-col gap-4">
				<button hlmBtn class="self-start" variant="outline" (click)="showPanel.update((visible) => !visible)">
					{{ showPanel() ? 'Remove panel' : 'Add panel' }}
				</button>

				<hlm-resizable-group class="min-h-[200px] max-w-md rounded-lg border md:min-w-[450px]" [(layout)]="layout">
					<hlm-resizable-panel defaultSize="40">
						<div class="flex h-full items-center justify-center p-6">
							<span class="font-semibold">One</span>
						</div>
					</hlm-resizable-panel>
					<hlm-resizable-handle withHandle />
					@if (showPanel()) {
						<hlm-resizable-panel defaultSize="25">
							<div class="flex h-full items-center justify-center p-6">
								<span class="font-semibold">Dynamic</span>
							</div>
						</hlm-resizable-panel>
						<hlm-resizable-handle withHandle />
					}
					<hlm-resizable-panel defaultSize="60">
						<div class="flex h-full items-center justify-center p-6">
							<span class="font-semibold">Two</span>
						</div>
					</hlm-resizable-panel>
				</hlm-resizable-group>
			</div>
		`,
	}),
});

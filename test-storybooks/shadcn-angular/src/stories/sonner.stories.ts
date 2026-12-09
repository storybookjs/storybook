import { toast } from '@spartan-ng/brain/sonner';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmToaster, HlmToasterImports } from '@spartan-ng/helm/sonner';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/**
 * An opinionated toast component for Angular.
 *
 * Add the `HlmToaster` component to your root component.
 */
const meta = preview.meta({
	title: 'Components/Sonner',
	component: HlmToaster,
	decorators: [
		moduleMetadata({ imports: [HlmToasterImports, HlmButtonImports] }),
	],
});

export const Demo = meta.story({
	render: () => ({
		props: {
			showToast() {
				toast('Event has been created', {
					description: 'Sunday, December 03, 2023 at 9:00 AM',
					action: {
						label: 'Undo',
						onClick: () => console.log('Undo'),
					},
				});
			},
		},
		template: `
			<hlm-toaster />
			<button hlmBtn variant="outline" (click)="showToast()">Show Toast</button>
		`,
	}),
});

export const Types = meta.story({
	render: () => ({
		props: {
			showToast() {
				toast('Event has been created');
			},
			showSuccess() {
				toast.success('Event has been created');
			},
			showError() {
				toast.error('Failed to create event');
			},
			showWarning() {
				toast.warning('Event is missing a name');
			},
			showInfo() {
				toast.info('Event will start in 10 minutes');
			},
			showPromise() {
				toast.promise<{ name: string }>(
					() => new Promise((resolve) => setTimeout(() => resolve({ name: 'Angular Connect' }), 2000)),
					{
						loading: 'Loading...',
						success: (data) => `${data.name} has been created`,
						error: 'Error',
					},
				);
			},
		},
		template: `
			<div class="flex flex-wrap justify-center gap-2">
				<button hlmBtn variant="outline" (click)="showToast()">Default</button>
				<button hlmBtn variant="outline" (click)="showSuccess()">Success</button>
				<button hlmBtn variant="outline" (click)="showInfo()">Info</button>
				<button hlmBtn variant="outline" (click)="showError()">Error</button>
				<button hlmBtn variant="outline" (click)="showWarning()">Warning</button>
				<button hlmBtn variant="outline" (click)="showPromise()">Promise</button>
			</div>
		`,
	}),
});

export const Description = meta.story({
	render: () => ({
		props: {
			showToast() {
				toast('Event has been created', {
					description: 'Monday, January 3rd at 6:00pm',
				});
			},
		},
		template: `
			<button hlmBtn variant="outline" (click)="showToast()">Show Toast</button>
		`,
	}),
});

export const Position = meta.story({
	render: () => ({
		props: {
			showTopLeft() {
				toast('Event has been created', {
					position: 'top-left',
				});
			},
			showTopCenter() {
				toast('Event has been created', {
					position: 'top-center',
				});
			},
			showTopRight() {
				toast('Event has been created', {
					position: 'top-right',
				});
			},
			showBottomLeft() {
				toast('Event has been created', {
					position: 'bottom-left',
				});
			},
			showBottomCenter() {
				toast('Event has been created', {
					position: 'bottom-center',
				});
			},
			showBottomRight() {
				toast('Event has been created', {
					position: 'bottom-right',
				});
			},
		},
		template: `
			<div class="flex flex-wrap justify-center gap-2">
				<button hlmBtn variant="outline" (click)="showTopLeft()">Top Left</button>
				<button hlmBtn variant="outline" (click)="showTopCenter()">Top Center</button>
				<button hlmBtn variant="outline" (click)="showTopRight()">Top Right</button>
				<button hlmBtn variant="outline" (click)="showBottomLeft()">Bottom Left</button>
				<button hlmBtn variant="outline" (click)="showBottomCenter()">Bottom Center</button>
				<button hlmBtn variant="outline" (click)="showBottomRight()">Bottom Right</button>
			</div>
		`,
	}),
});

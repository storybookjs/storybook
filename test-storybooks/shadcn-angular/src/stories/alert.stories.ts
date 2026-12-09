import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideAlertCircle, lucideAlertTriangle, lucideCircleCheck, lucideInfo } from '@ng-icons/lucide';
import { HlmAlert, HlmAlertImports } from '@spartan-ng/helm/alert';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Displays a callout for user attention. */
const meta = preview.meta({
	title: 'Components/Alert',
	component: HlmAlert,
	decorators: [
		moduleMetadata({
			imports: [HlmAlertImports, NgIcon, HlmButtonImports],
			providers: [provideIcons({ lucideAlertCircle, lucideAlertTriangle, lucideCircleCheck, lucideInfo })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="grid w-full max-w-md items-start gap-4">
				<hlm-alert>
					<ng-icon name="lucideCircleCheck" />
					<h4 hlmAlertTitle>Payment successful</h4>
					<p hlmAlertDescription>
						Your payment of $29.99 has been processed. A receipt has been sent to your email address.
					</p>
				</hlm-alert>
				<hlm-alert>
					<ng-icon name="lucideInfo" />
					<h4 hlmAlertTitle>New feature available</h4>
					<p hlmAlertDescription>We've added dark mode support. You can enable it in your account settings.</p>
				</hlm-alert>
			</div>
		`,
	}),
});

/** Use `variant="destructive"` to create a destructive alert. */
export const Destructive = meta.story({
	render: () => ({
		template: `
			<hlm-alert variant="destructive" class="max-w-md">
				<ng-icon name="lucideAlertCircle" />
				<h4 hlmAlertTitle>Payment failed</h4>
				<p hlmAlertDescription>Your payment could not be processed. Please check your payment method and try again.</p>
			</hlm-alert>
		`,
	}),
});

/** Use `hlmAlertAction` to add a button or other action element to the alert. */
export const Action = meta.story({
	render: () => ({
		template: `
			<hlm-alert class="max-w-md">
				<h4 hlmAlertTitle>Dark mode is now available</h4>
				<p hlmAlertDescription>Enable it under your profile settings to get started.</p>
				<div hlmAlertAction>
					<button hlmBtn size="xs">Enable</button>
				</div>
			</hlm-alert>
		`,
	}),
});

/**
 * You can customize the alert colors by adding custom classes such as `bg-amber-50
 * dark:bg-amber-950` to the `hlm-alert` component.
 */
export const CustomColors = meta.story({
	render: () => ({
		template: `
			<hlm-alert
				class="max-w-md border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-50"
			>
				<ng-icon name="lucideAlertTriangle" />
				<h4 hlmAlertTitle>Your subscription will expire in 3 days.</h4>
				<p hlmAlertDescription>
					Renew now to avoid service interruption or upgrade to a paid plan to continue using the service.
				</p>
			</hlm-alert>
		`,
	}),
});

import { signal } from '@angular/core';
import { HlmAccordion, HlmAccordionImports } from '@spartan-ng/helm/accordion';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** A vertically stacked set of interactive headings that each reveal a section of content. */
const meta = preview.meta({
	title: 'Components/Accordion',
	component: HlmAccordion,
	decorators: [
		moduleMetadata({ imports: [HlmAccordionImports, HlmButtonImports, HlmCardImports] }),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="max-w-sm block h-[250px]">
				<hlm-accordion>
					<hlm-accordion-item>
						<hlm-accordion-trigger>What are your shipping options?</hlm-accordion-trigger>
						<hlm-accordion-content>
							We offer standard (5-7 days), express (2-3 days), and overnight shipping. Free shipping on international
							orders.
						</hlm-accordion-content>
					</hlm-accordion-item>

					<hlm-accordion-item>
						<hlm-accordion-trigger>What is your return policy?</hlm-accordion-trigger>
						<hlm-accordion-content>
							Returns accepted within 30 days. Items must be unused and in original packaging. Refunds processed within 5-7
							business days.
						</hlm-accordion-content>
					</hlm-accordion-item>

					<hlm-accordion-item>
						<hlm-accordion-trigger>How can I contact customer support?</hlm-accordion-trigger>
						<hlm-accordion-content>
							Reach us via email, live chat, or phone. We respond within 24 hours during business days.
						</hlm-accordion-content>
					</hlm-accordion-item>
				</hlm-accordion>
			</div>
		`,
	}),
});

/**
 * The `type` input can be set to 'multiple' to allow multiple items to be opened at the same time.
 *
 * The `isOpened` input can be used to set the initial state of an accordion item.
 */
export const Multiple = meta.story({
	render: () => ({
		template: `
			<div class="max-w-sm h-[380px] flex flex-col justify-between">
				<hlm-accordion type="multiple">
					<hlm-accordion-item [isOpened]="true">
						<hlm-accordion-trigger>Notification Settings</hlm-accordion-trigger>
						<hlm-accordion-content>Manage how you receive notifications. You can enable email alerts for updates or push notifications for mobile devices.</hlm-accordion-content>
					</hlm-accordion-item>
					<hlm-accordion-item [isOpened]="false">
						<hlm-accordion-trigger>Privacy &amp; Security</hlm-accordion-trigger>
						<hlm-accordion-content>Control your privacy settings and security preferences. Enable two-factor authentication, manage connected devices, review active sessions, and configure data sharing preferences. You can also download your data or delete your account.</hlm-accordion-content>
					</hlm-accordion-item>
					<hlm-accordion-item [isOpened]="false">
						<hlm-accordion-trigger>Billing &amp; Subscription</hlm-accordion-trigger>
						<hlm-accordion-content>View your current plan, payment history, and upcoming invoices. Update your payment method, change your subscription tier, or cancel your subscription.</hlm-accordion-content>
					</hlm-accordion-item>
				</hlm-accordion>
			</div>
		`,
	}),
});

/** Use the `disabled` prop on the `hlm-accordion-item` to disable an item. */
export const Disabled = meta.story({
	render: () => ({
		template: `
			<div class="max-w-sm h-[250px]">
				<hlm-accordion>
					<hlm-accordion-item>
						<hlm-accordion-trigger>Can I access my account history?</hlm-accordion-trigger>
						<hlm-accordion-content>
							Yes, you can view your complete account history including all transactions, plan changes, and support tickets
							in the Account History section of your dashboard.
						</hlm-accordion-content>
					</hlm-accordion-item>
					<hlm-accordion-item disabled>
						<hlm-accordion-trigger>Premium feature information</hlm-accordion-trigger>
						<hlm-accordion-content>
							This section contains information about premium features. Upgrade your plan to access this content.
						</hlm-accordion-content>
					</hlm-accordion-item>
					<hlm-accordion-item>
						<hlm-accordion-trigger>How do I update my email address?</hlm-accordion-trigger>
						<hlm-accordion-content>
							You can update your email address in your account settings. You'll receive a verification email at your new
							address to confirm the change.
						</hlm-accordion-content>
					</hlm-accordion-item>
				</hlm-accordion>
			</div>
		`,
	}),
});

/**
 * Add `border` to the `hlm-accordion` and `border-b last:border-b-0` to the `hlm-accordion-item`
 * to add borders to the items.
 */
export const Borders = meta.story({
	render: () => ({
		template: `
			<div class="max-w-lg h-[320px] flex flex-col justify-between">
				<hlm-accordion class="rounded-lg border">
					<hlm-accordion-item class="border-b px-4 last:border-b-0">
						<hlm-accordion-trigger>
							How does billing work?
						</hlm-accordion-trigger>
						<hlm-accordion-content>We offer monthly and annual subscription plans. Billing is charged at the beginning of each cycle, and you can cancel anytime. All plans include automatic backups, 24/7 support, and unlimited team members.</hlm-accordion-content>
					</hlm-accordion-item>
					<hlm-accordion-item class="border-b px-4 last:border-b-0">
						<hlm-accordion-trigger>
							Is my data secure?
						</hlm-accordion-trigger>
						<hlm-accordion-content>Yes. We use end-to-end encryption, SOC 2 Type II compliance, and regular third-party security audits. All data is encrypted at rest and in transit using industry-standard protocols.</hlm-accordion-content>
					</hlm-accordion-item>
					<hlm-accordion-item class="border-b px-4 last:border-b-0">
						<hlm-accordion-trigger>
							What integrations do you support?
						</hlm-accordion-trigger>
						<hlm-accordion-content>We integrate with 500+ popular tools including Slack, Zapier, Salesforce, HubSpot, and more. You can also build custom integrations using our REST API and webhooks.</hlm-accordion-content>
					</hlm-accordion-item>
				</hlm-accordion>
			</div>
		`,
	}),
});

/**
 * Content added or removed with `@if` (or any async data) is measured as it changes, so the panel
 * animates to fit its new height while it stays open.
 */
export const DynamicContent = meta.story({
	name: 'Dynamic content',
	render: () => ({
		props: {
			showDetails: signal(false),
		},
		template: `
			<div class="block max-w-sm">
				<hlm-accordion>
					<hlm-accordion-item isOpened>
						<hlm-accordion-trigger>What's included in my plan?</hlm-accordion-trigger>
						<hlm-accordion-content>
							<p>Your plan includes analytics, alerts, and email support.</p>
							@if (showDetails()) {
								<ul class="mt-2 list-disc pl-4">
									<li>Priority support</li>
									<li>Custom dashboards</li>
									<li>Unlimited team seats</li>
								</ul>
							}
							<button hlmBtn size="sm" variant="outline" class="mt-3" (click)="showDetails.set(!showDetails())">
								{{ showDetails() ? 'Hide' : 'Show' }} details
							</button>
						</hlm-accordion-content>
					</hlm-accordion-item>
				</hlm-accordion>
			</div>
		`,
	}),
});

/** Wrap the `hlm-accordion` inside a `hlm-card` component. */
export const Card = meta.story({
	render: () => ({
		template: `
			<div class="max-w-lg h-[32rem] md:h-[28rem] flex flex-col justify-between">
				<hlm-card class="w-full max-w-sm">
					<hlm-card-header>
						<h3 hlmCardTitle>Subscription & Billing</h3>
						<p hlmCardDescription>Common questions about your account, plans, payments and cancellations.</p>
					</hlm-card-header>
					<div hlmCardContent>
						<hlm-accordion>
							<hlm-accordion-item>
								<hlm-accordion-trigger>
									What subscription plans do you offer?
								</hlm-accordion-trigger>
								<hlm-accordion-content>
									We offer three subscription tiers: Starter ($9/month), Professional ($29/month), and Enterprise ($99/month). Each plan includes increasing storage limits, API access, priority support, and team collaboration features.
								</hlm-accordion-content>
							</hlm-accordion-item>
							<hlm-accordion-item>
								<hlm-accordion-trigger>
									How does billing work?
								</hlm-accordion-trigger>
								<hlm-accordion-content>
									Billing occurs automatically at the start of each billing cycle. We accept all major credit cards, PayPal, and ACH transfers for enterprise customers. You'll receive an invoice via email after each payment.
								</hlm-accordion-content>
							</hlm-accordion-item>
							<hlm-accordion-item>
								<hlm-accordion-trigger>
									How do I cancel my subscription?
								</hlm-accordion-trigger>
								<hlm-accordion-content>
									You can cancel your subscription anytime from your account settings. There are no cancellation fees or penalties. Your access will continue until the end of your current billing period.
								</hlm-accordion-content>
							</hlm-accordion-item>
						</hlm-accordion>
					</div>
				</hlm-card>
			</div>
		`,
	}),
});

/**
 * Use `hlmAccordionContentLazy` on an `ng-template` inside `hlm-accordion-content` to keep an
 * item's content out of the DOM until it is opened for the first time. This is particularly useful
 * when panels trigger network requests or render expensive component trees. The content is created
 * once on first open and remains alive for subsequent opens.
 */
export const LazyLoading = meta.story({
	render: () => ({
		template: `
			<div class="block w-full max-w-sm">
				<hlm-accordion>
					<hlm-accordion-item>
						<hlm-accordion-trigger>Account</hlm-accordion-trigger>
						<hlm-accordion-content>
							<ng-template hlmAccordionContentLazy>
								<p>This content was lazily loaded when the item was first opened.</p>
							</ng-template>
						</hlm-accordion-content>
					</hlm-accordion-item>

					<hlm-accordion-item>
						<hlm-accordion-trigger>Password</hlm-accordion-trigger>
						<hlm-accordion-content>
							<ng-template hlmAccordionContentLazy>
								<p>This content was lazily loaded when the item was first opened.</p>
							</ng-template>
						</hlm-accordion-content>
					</hlm-accordion-item>
				</hlm-accordion>
			</div>
		`,
	}),
});

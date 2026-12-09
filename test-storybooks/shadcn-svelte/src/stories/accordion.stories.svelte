<script module lang="ts">
	import * as Accordion from "$lib/components/ui/accordion/index.js";
	import * as Card from "$lib/components/ui/card/index.js";
	import preview from "../../.storybook/preview";

	/** A vertically stacked set of interactive headings that each reveal a section of content. */
	const { Story } = preview.meta({
		title: "Components/Accordion",
		component: Accordion.Root,
	});
</script>

<Story name="Demo" asChild>
	<Accordion.Root type="single" value="shipping" class="max-w-lg">
		<Accordion.Item value="shipping">
			<Accordion.Trigger>What are your shipping options?</Accordion.Trigger>
			<Accordion.Content>
				We offer standard (5-7 days), express (2-3 days), and overnight shipping. Free shipping on
				international orders.
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="returns">
			<Accordion.Trigger>What is your return policy?</Accordion.Trigger>
			<Accordion.Content>
				Returns accepted within 30 days. Items must be unused and in original packaging. Refunds
				processed within 5-7 business days.
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="support">
			<Accordion.Trigger>How can I contact customer support?</Accordion.Trigger>
			<Accordion.Content>
				Reach us via email, live chat, or phone. We respond within 24 hours during business days.
			</Accordion.Content>
		</Accordion.Item>
	</Accordion.Root>
</Story>

<!-- A basic accordion that shows one item at a time. The first item is open by default. -->
<Story name="Basic" asChild>
	<Accordion.Root type="single" value="item-1" class="max-w-lg">
		<Accordion.Item value="item-1">
			<Accordion.Trigger>How do I reset my password?</Accordion.Trigger>
			<Accordion.Content>
				Click on 'Forgot Password' on the login page, enter your email address, and we'll send you a
				link to reset your password. The link will expire in 24 hours.
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="item-2">
			<Accordion.Trigger>Can I change my subscription plan?</Accordion.Trigger>
			<Accordion.Content>
				Yes, you can upgrade or downgrade your plan at any time from your account settings. Changes
				will be reflected in your next billing cycle.
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="item-3">
			<Accordion.Trigger>What payment methods do you accept?</Accordion.Trigger>
			<Accordion.Content>
				We accept all major credit cards, PayPal, and bank transfers. All payments are processed
				securely through our payment partners.
			</Accordion.Content>
		</Accordion.Item>
	</Accordion.Root>
</Story>

<!-- Use `type="multiple"` to allow multiple items to be open at the same time. -->
<Story name="Multiple" asChild>
	<Accordion.Root type="multiple" value={["notifications"]} class="max-w-lg">
		<Accordion.Item value="notifications">
			<Accordion.Trigger>Notification Settings</Accordion.Trigger>
			<Accordion.Content>
				Manage how you receive notifications. You can enable email alerts for updates or push
				notifications for mobile devices.
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="privacy">
			<Accordion.Trigger>Privacy & Security</Accordion.Trigger>
			<Accordion.Content>
				Control your privacy settings and security preferences. Enable two-factor authentication,
				manage connected devices, review active sessions, and configure data sharing preferences.
				You can also download your data or delete your account.
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="billing">
			<Accordion.Trigger>Billing & Subscription</Accordion.Trigger>
			<Accordion.Content>
				View your current plan, payment history, and upcoming invoices. Update your payment method,
				change your subscription tier, or cancel your subscription.
			</Accordion.Content>
		</Accordion.Item>
	</Accordion.Root>
</Story>

<!-- Use the `disabled` prop on `Accordion.Item` to disable individual items. -->
<Story name="Disabled" asChild>
	<Accordion.Root type="single" class="w-full">
		<Accordion.Item value="item-1">
			<Accordion.Trigger>Can I access my account history?</Accordion.Trigger>
			<Accordion.Content>
				Yes, you can view your complete account history including all transactions, plan changes, and
				support tickets in the Account History section of your dashboard.
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="item-2" disabled>
			<Accordion.Trigger>Premium feature information</Accordion.Trigger>
			<Accordion.Content>
				This section contains information about premium features. Upgrade your plan to access this
				content.
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="item-3">
			<Accordion.Trigger>How do I update my email address?</Accordion.Trigger>
			<Accordion.Content>
				You can update your email address in your account settings. You'll receive a verification
				email at your new address to confirm the change.
			</Accordion.Content>
		</Accordion.Item>
	</Accordion.Root>
</Story>

<!-- Add `border` to the `Accordion.Root` and `border-b last:border-b-0` to the `Accordion.Item` to add borders to the items. -->
<Story name="Borders" asChild>
	<Accordion.Root type="single" value="billing" class="max-w-lg rounded-lg border">
		<Accordion.Item value="billing" class="border-b px-4 last:border-b-0">
			<Accordion.Trigger>How does billing work?</Accordion.Trigger>
			<Accordion.Content>
				We offer monthly and annual subscription plans. Billing is charged at the beginning of each
				cycle, and you can cancel anytime. All plans include automatic backups, 24/7 support, and
				unlimited team members.
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="security" class="border-b px-4 last:border-b-0">
			<Accordion.Trigger>Is my data secure?</Accordion.Trigger>
			<Accordion.Content>
				Yes. We use end-to-end encryption, SOC 2 Type II compliance, and regular third-party
				security audits. All data is encrypted at rest and in transit using industry-standard
				protocols.
			</Accordion.Content>
		</Accordion.Item>
		<Accordion.Item value="integration" class="border-b px-4 last:border-b-0">
			<Accordion.Trigger>What integrations do you support?</Accordion.Trigger>
			<Accordion.Content>
				We integrate with 500+ popular tools including Slack, Zapier, Salesforce, HubSpot, and more.
				You can also build custom integrations using our REST API and webhooks.
			</Accordion.Content>
		</Accordion.Item>
	</Accordion.Root>
</Story>

<!-- Wrap the `Accordion.Root` in a `Card` component. -->
<Story name="Card" asChild>
	<Card.Root class="w-full max-w-sm">
		<Card.Header>
			<Card.Title>Subscription & Billing</Card.Title>
			<Card.Description>
				Common questions about your account, plans, payments and cancellations.
			</Card.Description>
		</Card.Header>
		<Card.Content>
			<Accordion.Root type="single" value="plans">
				<Accordion.Item value="plans">
					<Accordion.Trigger>What subscription plans do you offer?</Accordion.Trigger>
					<Accordion.Content>
						We offer three subscription tiers: Starter ($9/month), Professional ($29/month), and
						Enterprise ($99/month). Each plan includes increasing storage limits, API access,
						priority support, and team collaboration features.
					</Accordion.Content>
				</Accordion.Item>
				<Accordion.Item value="billing">
					<Accordion.Trigger>How does billing work?</Accordion.Trigger>
					<Accordion.Content>
						Billing occurs automatically at the start of each billing cycle. We accept all major
						credit cards, PayPal, and ACH transfers for enterprise customers. You'll receive an
						invoice via email after each payment.
					</Accordion.Content>
				</Accordion.Item>
				<Accordion.Item value="cancel">
					<Accordion.Trigger>How do I cancel my subscription?</Accordion.Trigger>
					<Accordion.Content>
						You can cancel your subscription anytime from your account settings. There are no
						cancellation fees or penalties. Your access will continue until the end of your current
						billing period.
					</Accordion.Content>
				</Accordion.Item>
			</Accordion.Root>
		</Card.Content>
	</Card.Root>
</Story>

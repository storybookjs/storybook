import { computed, signal } from '@angular/core';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCard, HlmCardImports } from '@spartan-ng/helm/card';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmToggleGroupImports } from '@spartan-ng/helm/toggle-group';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Displays a card with header, content, and footer. */
const meta = preview.meta({
	title: 'Components/Card',
	component: HlmCard,
	decorators: [
		moduleMetadata({
			imports: [
				HlmCardImports,
				HlmLabelImports,
				HlmInputImports,
				HlmButtonImports,
				HlmToggleGroupImports,
				HlmBadgeImports,
			],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-md">
				<hlm-card class="w-full max-w-sm">
					<hlm-card-header>
						<h3 hlmCardTitle>Login to your account</h3>
						<p hlmCardDescription>Enter your email below to login to your account</p>

						<div hlmCardAction>
							<button hlmBtn variant="link">Sign Up</button>
						</div>
					</hlm-card-header>

					<div hlmCardContent>
						<form id="login-form">
							<div class="flex flex-col gap-6">
								<div class="grid gap-2">
									<label hlmLabel for="email">Email</label>
									<input type="email" id="email" placeholder="m@example.com" required hlmInput />
								</div>

								<div class="grid gap-2">
									<div class="flex items-center">
										<label hlmLabel for="password">Password</label>
										<a href="#" class="ml-auto inline-block text-sm underline-offset-4 hover:underline">
											Forgot your password?
										</a>
									</div>
									<input type="password" id="password" hlmInput />
								</div>
							</div>
						</form>
					</div>

					<hlm-card-footer class="flex-col gap-2">
						<button hlmBtn type="submit" class="w-full" form="login-form">Login</button>
						<button hlmBtn variant="outline" class="w-full">Login with Google</button>
					</hlm-card-footer>
				</hlm-card>
			</div>
		`,
	}),
});

/**
 * Use the `size="sm"` prop to set the size of the card to small. The small size variant uses
 * smaller spacing.
 */
export const Size = meta.story({
	render: () => ({
		template: `
			<hlm-card size="sm" class="mx-auto w-full max-w-sm">
				<hlm-card-header>
					<h3 hlmCardTitle>Small Card</h3>
					<p hlmCardDescription>This card uses the small size variant.</p>
				</hlm-card-header>
				<div hlmCardContent>
					<p>The card component supports a size prop that can be set to "sm" for a more compact appearance.</p>
				</div>
				<hlm-card-footer>
					<button hlmBtn variant="outline" size="sm" class="w-full">Action</button>
				</hlm-card-footer>
			</hlm-card>
		`,
	}),
});

/**
 * In addition to the `size` prop, you can use the `--card-spacing` CSS variable to control the
 * spacing between sections and the inset of card parts.
 *
 * Use negative margins with `-mx-(--card-spacing)` to make content go edge to edge while keeping
 * it aligned with the card inset. When the edge-to-edge content sits above a footer, use
 * `-mb-(--card-spacing)` on `hlmCardContent` to remove the section gap.
 */
export const Spacing = meta.story({
	render: () => {
		const spacing = signal('4');
		const spacingOptions = [
			{
				className: '[--card-spacing:--spacing(4)]',
				label: '16px',
				value: '4',
			},
			{
				className: '[--card-spacing:--spacing(5)]',
				label: '20px',
				value: '5',
			},
			{
				className: '[--card-spacing:--spacing(6)]',
				label: '24px',
				value: '6',
			},
			{
				className: '[--card-spacing:--spacing(8)]',
				label: '32px',
				value: '8',
			},
		];
		const spacingClass = computed(
			() => spacingOptions.find((option) => option.value === spacing())?.className,
		);
		return {
			props: {
				spacing,
				spacingOptions,
				spacingClass,
			},
			template: `
				<div class="w-full max-w-md grid gap-4">
					<hlm-toggle-group type="single" size="sm" variant="outline" spacing="2" [(value)]="spacing">
						@for (space of spacingOptions; track $index) {
							<button hlmToggleGroupItem [value]="space.value" [aria-label]="'Toggle ' + space.label">
								{{ space.label }}
							</button>
						}
					</hlm-toggle-group>

					<hlm-card class="w-full max-w-sm" [class]="spacingClass()">
						<hlm-card-header>
							<h3 hlmCardTitle>Login to your account</h3>
							<p hlmCardDescription>Enter your email below to login to your account</p>

							<div hlmCardAction>
								<button hlmBtn variant="link">Sign Up</button>
							</div>
						</hlm-card-header>

						<div hlmCardContent>
							<form id="login-form">
								<div class="flex flex-col gap-6">
									<div class="grid gap-2">
										<label hlmLabel for="email">Email</label>
										<input type="email" id="email" placeholder="m@example.com" required hlmInput />
									</div>

									<div class="grid gap-2">
										<div class="flex items-center">
											<label hlmLabel for="password">Password</label>
											<a href="#" class="ml-auto inline-block text-sm underline-offset-4 hover:underline">
												Forgot your password?
											</a>
										</div>
										<input type="password" id="password" hlmInput />
									</div>
								</div>
							</form>
						</div>

						<hlm-card-footer class="flex-col gap-2">
							<button hlmBtn type="submit" class="w-full" form="login-form">Login</button>
							<button hlmBtn variant="outline" class="w-full">Login with Google</button>
						</hlm-card-footer>
					</hlm-card>
				</div>
			`,
		};
	},
});

export const CardEdgeToEdge = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-md">
				<hlm-card class="mx-auto w-full max-w-sm">
					<hlm-card-header>
						<h3 hlmCardTitle>Terms of Service</h3>
						<p hlmCardDescription>Review the terms before accepting the agreement.</p>
					</hlm-card-header>

					<div hlmCardContent class="-mb-(--card-spacing)">
						<div
							class="bg-muted/50 -mx-(--card-spacing) max-h-48 space-y-4 overflow-y-scroll border-t px-(--card-spacing) py-4 text-sm leading-relaxed"
						>
							<p>
								These terms govern your use of the workspace, including access to shared documents, project files, and
								collaboration tools.
							</p>
							<p>
								You are responsible for the content you upload and for ensuring that your team has the appropriate
								permissions to view or edit it.
							</p>
							<p>
								We may update features or limits as the service evolves. When those changes materially affect your workflow,
								we will notify your workspace administrators.
							</p>
							<p>
								By continuing, you agree to keep your account credentials secure and to follow your organization&apos;s
								acceptable use policies.
							</p>
						</div>
					</div>

					<hlm-card-footer class="justify-end gap-2 pt-(--card-spacing)">
						<button hlmBtn variant="outline">Decline</button>
						<button hlmBtn>Accept</button>
					</hlm-card-footer>
				</hlm-card>
			</div>
		`,
	}),
});

export const Image = meta.story({
	render: () => ({
		template: `
			<hlm-card class="relative mx-auto w-full max-w-sm pt-0">
				<div class="bg-primary absolute inset-0 z-30 aspect-video opacity-50 mix-blend-color"></div>
				<img
					src="https://images.unsplash.com/photo-1604076850742-4c7221f3101b?q=80&w=1887&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D"
					alt="Event cover"
					class="relative z-20 aspect-video w-full object-cover brightness-60 grayscale dark:brightness-40"
				/>
				<hlm-card-header>
					<div hlmCardAction>
						<span hlmBadge variant="secondary">Featured</span>
					</div>
					<h3 hlmCardTitle>Design systems meetup</h3>
					<p hlmCardDescription>A practical talk on component APIs, accessibility, and shipping faster.</p>
				</hlm-card-header>
				<hlm-card-footer>
					<button hlmBtn class="w-full">View Event</button>
				</hlm-card-footer>
			</hlm-card>
		`,
	}),
});

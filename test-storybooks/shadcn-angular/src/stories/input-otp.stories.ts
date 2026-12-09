import { Component, OnDestroy, afterNextRender, computed, signal } from '@angular/core';
import { FormField, FormRoot, form, maxLength, minLength, required, submit } from '@angular/forms/signals';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideRefreshCw } from '@ng-icons/lucide';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputOtp, HlmInputOtpImports } from '@spartan-ng/helm/input-otp';
import { HlmToasterImports } from '@spartan-ng/helm/sonner';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Accessible one-time password component. */
const meta = preview.meta({
	title: 'Components/Input OTP',
	component: HlmInputOtp,
	decorators: [
		moduleMetadata({ imports: [HlmInputOtpImports, HlmFieldImports] }),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<hlm-input-otp length="6">
				<hlm-input-otp-group>
					<hlm-input-otp-slot index="0" />
					<hlm-input-otp-slot index="1" />
					<hlm-input-otp-slot index="2" />
				</hlm-input-otp-group>
				<hlm-input-otp-separator />
				<hlm-input-otp-group>
					<hlm-input-otp-slot index="3" />
					<hlm-input-otp-slot index="4" />
					<hlm-input-otp-slot index="5" />
				</hlm-input-otp-group>
			</hlm-input-otp>
		`,
	}),
});

/**
 * Use the `slotPattern` prop to restrict the characters that can be entered. The example below
 * only accepts digits.
 */
export const Pattern = meta.story({
	render: () => ({
		template: `
			<hlm-field class="mx-auto max-w-xs">
				<label hlmFieldLabel for="input-otp-pattern">Digit only</label>
				<hlm-input-otp inputId="input-otp-pattern" slotPattern="[0-9]" length="6">
					<hlm-input-otp-group>
						<hlm-input-otp-slot index="0" />
						<hlm-input-otp-slot index="1" />
						<hlm-input-otp-slot index="2" />
					</hlm-input-otp-group>
					<hlm-input-otp-separator />
					<hlm-input-otp-group>
						<hlm-input-otp-slot index="3" />
						<hlm-input-otp-slot index="4" />
						<hlm-input-otp-slot index="5" />
					</hlm-input-otp-group>
				</hlm-input-otp>
			</hlm-field>
		`,
	}),
});

/** Use the `hlm-input-otp-separator` component to add a separator between input groups. */
export const Separator = meta.story({
	render: () => ({
		template: `
			<hlm-input-otp length="6">
				<hlm-input-otp-group>
					<hlm-input-otp-slot index="0" />
					<hlm-input-otp-slot index="1" />
				</hlm-input-otp-group>
				<hlm-input-otp-separator />
				<hlm-input-otp-group>
					<hlm-input-otp-slot index="2" />
					<hlm-input-otp-slot index="3" />
				</hlm-input-otp-group>
				<hlm-input-otp-separator />
				<hlm-input-otp-group>
					<hlm-input-otp-slot index="4" />
					<hlm-input-otp-slot index="5" />
				</hlm-input-otp-group>
			</hlm-input-otp>
		`,
	}),
});

/** Use the `disabled` prop to disable the input. */
export const Disabled = meta.story({
	render: () => ({
		template: `
			<hlm-input-otp value="123456" disabled length="6">
				<hlm-input-otp-group>
					<hlm-input-otp-slot index="0" />
					<hlm-input-otp-slot index="1" />
					<hlm-input-otp-slot index="2" />
				</hlm-input-otp-group>
				<hlm-input-otp-separator />
				<hlm-input-otp-group>
					<hlm-input-otp-slot index="3" />
					<hlm-input-otp-slot index="4" />
					<hlm-input-otp-slot index="5" />
				</hlm-input-otp-group>
			</hlm-input-otp>
		`,
	}),
});

/** Use the `forceInvalid` prop to mark the input and its slots as invalid. */
export const Invalid = meta.story({
	render: () => ({
		template: `
			<hlm-input-otp length="6" forceInvalid>
				<hlm-input-otp-group>
					<hlm-input-otp-slot index="0" />
					<hlm-input-otp-slot index="1" />
					<hlm-input-otp-slot index="2" />
				</hlm-input-otp-group>
				<hlm-input-otp-separator />
				<hlm-input-otp-group>
					<hlm-input-otp-slot index="3" />
					<hlm-input-otp-slot index="4" />
					<hlm-input-otp-slot index="5" />
				</hlm-input-otp-group>
			</hlm-input-otp>
		`,
	}),
});

/** A common pattern for PIN codes. Use `slotPattern="[0-9]"` and `length="4"` . */
export const FourDigits = meta.story({
	render: () => ({
		template: `
			<hlm-input-otp slotPattern="[0-9]" length="4">
				<hlm-input-otp-group>
					<hlm-input-otp-slot index="0" />
					<hlm-input-otp-slot index="1" />
					<hlm-input-otp-slot index="2" />
					<hlm-input-otp-slot index="3" />
				</hlm-input-otp-group>
			</hlm-input-otp>
		`,
	}),
});

/** Use `slotPattern="[A-Za-z0-9]"` to accept both letters and numbers. */
export const Alphanumeric = meta.story({
	render: () => ({
		template: `
			<hlm-input-otp slotPattern="[A-Za-z0-9]" inputMode="text" length="6">
				<hlm-input-otp-group>
					<hlm-input-otp-slot index="0" />
					<hlm-input-otp-slot index="1" />
					<hlm-input-otp-slot index="2" />
				</hlm-input-otp-group>
				<hlm-input-otp-separator />
				<hlm-input-otp-group>
					<hlm-input-otp-slot index="3" />
					<hlm-input-otp-slot index="4" />
					<hlm-input-otp-slot index="5" />
				</hlm-input-otp-group>
			</hlm-input-otp>
		`,
	}),
});

/**
 * Use the `mask` prop to visually obscure entered characters. The form value remains unmasked.
 * Customize the mask character with `maskChar` .
 */
export const Masked = meta.story({
	render: () => ({
		template: `
			<hlm-input-otp mask length="6">
				<hlm-input-otp-group>
					<hlm-input-otp-slot index="0" />
					<hlm-input-otp-slot index="1" />
					<hlm-input-otp-slot index="2" />
				</hlm-input-otp-group>
				<hlm-input-otp-separator />
				<hlm-input-otp-group>
					<hlm-input-otp-slot index="3" />
					<hlm-input-otp-slot index="4" />
					<hlm-input-otp-slot index="5" />
				</hlm-input-otp-group>
			</hlm-input-otp>
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-input-otp-form',
	imports: [
		FormRoot,
		FormField,
		NgIcon,
		HlmButtonImports,
		HlmToasterImports,
		HlmCardImports,
		HlmFieldImports,
		HlmInputOtpImports,
	],
	providers: [provideIcons({ lucideRefreshCw })],
	host: {
		class: 'preview flex min-h-[350px] w-full justify-center items-center max-w-lg',
	},
	template: `
		<hlm-toaster />
		<hlm-card class="mx-auto">
			<hlm-card-header>
				<div hlmCardTitle>Verify your login</div>
				<div hlmCardDescription>
					Enter the verification code we sent to your email address:
					<span class="font-medium">m@example.com</span>
					.
				</div>
			</hlm-card-header>

			<form hlmCardContent id="otp-form" [formRoot]="form">
				<hlm-field>
					<div class="flex items-center justify-between">
						<label hlmFieldLabel>Verification code</label>
						<button hlmBtn variant="outline" size="xs" [disabled]="isResendDisabled()" (click)="resendOtp()">
							<ng-icon name="lucideRefreshCw" />
							Resend code
							@if (countdown() > 0) {
								in {{ countdown() }}s
							}
						</button>
					</div>
					<hlm-input-otp
						[length]="maxLength"
						inputId="otp-verification"
						[formField]="form.otp"
						[transformPaste]="transformPaste"
						(completed)="submit()"
					>
						<hlm-input-otp-group
							class="*:data-[slot=input-otp-slot]:h-12 *:data-[slot=input-otp-slot]:w-11 *:data-[slot=input-otp-slot]:text-xl"
						>
							<hlm-input-otp-slot index="0" />
							<hlm-input-otp-slot index="1" />
							<hlm-input-otp-slot index="2" />
						</hlm-input-otp-group>
						<hlm-input-otp-separator />
						<hlm-input-otp-group
							class="*:data-[slot=input-otp-slot]:h-12 *:data-[slot=input-otp-slot]:w-11 *:data-[slot=input-otp-slot]:text-xl"
						>
							<hlm-input-otp-slot index="3" />
							<hlm-input-otp-slot index="4" />
							<hlm-input-otp-slot index="5" />
						</hlm-input-otp-group>
					</hlm-input-otp>
					<hlm-field-description>
						<a href="#">I no longer have access to this email address.</a>
					</hlm-field-description>
				</hlm-field>
			</form>
			<hlm-card-footer>
				<hlm-field>
					<button type="submit" form="otp-form" hlmBtn [disabled]="form().invalid()">Verify</button>
					<div class="text-muted-foreground text-sm">
						Having trouble signing in?
						<a href="#" class="hover:text-primary underline underline-offset-4 transition-colors">Contact support</a>
					</div>
				</hlm-field>
			</hlm-card-footer>
		</hlm-card>
	`,
})
class InputOtpFormExample implements OnDestroy {
	private _intervalId?: NodeJS.Timeout;

	public readonly countdown = signal(60);
	public readonly isResendDisabled = computed(() => this.countdown() > 0);

	public maxLength = 6;

	/** Overrides global formatDate  */
	public transformPaste = (pastedText: string) => pastedText.replaceAll('-', '');

	private readonly _model = signal({
		otp: '',
	});

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.otp, { message: 'OTP is required' });
			minLength(schemaPath.otp, this.maxLength, { message: `OTP must be ${this.maxLength} characters` });
			maxLength(schemaPath.otp, this.maxLength, { message: `OTP must be ${this.maxLength} characters` });
		},
		{
			submission: {
				action: async () => {
					const model = this._model();
					console.log(model);
					toast('OTP submitted', {
						description: `Your OTP ${model.otp} has been submitted`,
					});
				},
			},
		},
	);

	constructor() {
		afterNextRender(() => this.startCountdown());
	}

	submit() {
		submit(this.form);
	}

	resendOtp() {
		// add your api request here to resend OTP
		this.resetCountdown();
	}

	ngOnDestroy() {
		this.stopCountdown();
	}

	private resetCountdown() {
		this.countdown.set(60);
		this.startCountdown();
	}

	private startCountdown() {
		this.stopCountdown();
		this._intervalId = setInterval(() => {
			this.countdown.update((countdown) => Math.max(0, countdown - 1));
			if (this.countdown() === 0) {
				this.stopCountdown();
			}
		}, 1000);
	}

	private stopCountdown() {
		if (this._intervalId) {
			clearInterval(this._intervalId);
			this._intervalId = undefined;
		}
	}
}

/** Sync the OTP to an Angular Signal Form by binding `[formField]` to `hlm-input-otp` . */
export const Form = meta.story({
	decorators: [moduleMetadata({ imports: [InputOtpFormExample] })],
	render: () => ({
		template: `
			<spartan-input-otp-form />
		`,
	}),
});

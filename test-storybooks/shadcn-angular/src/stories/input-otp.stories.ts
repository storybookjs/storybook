import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputOtp, HlmInputOtpImports } from '@spartan-ng/helm/input-otp';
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

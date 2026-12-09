import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmSwitch } from '@spartan-ng/helm/switch';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** A control that allows the user to toggle between checked and not checked. */
const meta = preview.meta({
	title: 'Components/Switch',
	component: HlmSwitch,
	decorators: [
		moduleMetadata({ imports: [HlmLabel, HlmSwitch, HlmFieldImports] }),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<label class="flex items-center" hlmLabel>
				<hlm-switch class="mr-2" />
				Airplane mode
			</label>
		`,
	}),
});

export const Description = meta.story({
	render: () => ({
		template: `
			<hlm-field orientation="horizontal" class="max-w-sm">
				<hlm-field-content>
					<label hlmFieldLabel for="switch-focus-mode">Share across devices</label>
					<p hlmFieldDescription>Focus is shared across devices, and turns off when you leave the app.</p>
				</hlm-field-content>
				<hlm-switch inputId="switch-focus-mode" />
			</hlm-field>
		`,
	}),
});

export const ChoiceCard = meta.story({
	render: () => ({
		template: `
			<div class="min-w-xs sm:min-w-sm">
				<hlm-field-group class="w-full max-w-sm">
					<label hlmFieldLabel for="switch-share">
						<hlm-field orientation="horizontal">
							<hlm-field-content>
								<hlm-field-title for="switch-focus-mode">Share across devices</hlm-field-title>
								<p hlmFieldDescription>Focus is shared across devices, and turns off when you leave the app.</p>
							</hlm-field-content>
							<hlm-switch inputId="switch-share" />
						</hlm-field>
					</label>
					<label hlmFieldLabel for="switch-notifications">
						<hlm-field orientation="horizontal">
							<hlm-field-content>
								<hlm-field-title for="switch-focus-mode">Enable notifications</hlm-field-title>
								<p hlmFieldDescription>Receive notifications when focus mode is enabled or disabled.</p>
							</hlm-field-content>
							<hlm-switch inputId="switch-notifications" />
						</hlm-field>
					</label>
				</hlm-field-group>
			</div>
		`,
	}),
});

export const Disabled = meta.story({
	render: () => ({
		template: `
			<hlm-field orientation="horizontal" data-disabled="true">
				<hlm-switch inputId="switch-disabled" disabled />
				<label hlmFieldLabel for="switch-disabled">Disabled</label>
			</hlm-field>
		`,
	}),
});

export const Invalid = meta.story({
	render: () => ({
		template: `
			<hlm-field orientation="horizontal" class="max-w-sm" forceInvalid>
				<hlm-field-content>
					<label hlmFieldLabel for="switch-invalid">Accept terms and conditions</label>
					<p hlmFieldDescription>You must accept the terms and conditions to continue.</p>
				</hlm-field-content>
				<hlm-switch inputId="switch-invalid" forceInvalid />
			</hlm-field>
		`,
	}),
});

export const Sizes = meta.story({
	render: () => ({
		template: `
			<div class="w-full max-w-40">
				<hlm-field-group>
					<hlm-field orientation="horizontal">
						<hlm-switch inputId="switch-size-sm" size="sm" />
						<label hlmFieldLabel for="switch-size-sm">Small</label>
					</hlm-field>
					<hlm-field orientation="horizontal">
						<hlm-switch inputId="switch-size-default" />
						<label hlmFieldLabel for="switch-size-default">Default</label>
					</hlm-field>
				</hlm-field-group>
			</div>
		`,
	}),
});

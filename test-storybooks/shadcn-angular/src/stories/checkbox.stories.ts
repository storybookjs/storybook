import { HlmCheckbox, HlmCheckboxImports } from '@spartan-ng/helm/checkbox';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** A control that allows the user to toggle between checked and not checked. */
const meta = preview.meta({
	title: 'Components/Checkbox',
	component: HlmCheckbox,
	decorators: [
		moduleMetadata({ imports: [HlmLabelImports, HlmCheckboxImports, HlmFieldImports] }),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="flex flex-col gap-6">
				<div class="flex items-center gap-3">
					<hlm-checkbox inputId="terms" />
					<label hlmLabel for="terms">Accept terms and conditions</label>
				</div>
				<div class="flex items-start gap-3">
					<hlm-checkbox inputId="terms-2" [checked]="true" />
					<div class="grid gap-2">
						<label hlmLabel for="terms-2">Accept terms and conditions</label>
						<p hlmFieldDescription>By clicking this checkbox, you agree to the terms and conditions.</p>
					</div>
				</div>
				<div class="flex items-start gap-3">
					<hlm-checkbox inputId="toggle" disabled />
					<label hlmLabel for="toggle">Enable notifications</label>
				</div>
				<label
					class="hover:bg-accent/50 flex items-start gap-3 rounded-lg border p-3 has-[[aria-checked=true]]:border-blue-600 has-[[aria-checked=true]]:bg-blue-50 dark:has-[[aria-checked=true]]:border-blue-900 dark:has-[[aria-checked=true]]:bg-blue-950"
				>
					<hlm-checkbox
						inputId="toggle-2"
						[checked]="true"
						class="data-[state=checked]:border-blue-600 data-[state=checked]:bg-blue-600 data-[state=checked]:text-white dark:data-[state=checked]:border-blue-700 dark:data-[state=checked]:bg-blue-700"
					/>
					<div class="grid gap-1.5 font-normal">
						<p class="text-sm leading-none font-medium">Enable notifications</p>
						<p hlmFieldDescription>You can enable or disable notifications at any time.</p>
					</div>
				</label>
			</div>
		`,
	}),
});

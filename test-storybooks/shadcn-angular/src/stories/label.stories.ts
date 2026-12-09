import { HlmCheckboxImports } from '@spartan-ng/helm/checkbox';
import { HlmLabel, HlmLabelImports } from '@spartan-ng/helm/label';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Gives the label a distinct look. */
const meta = preview.meta({
	title: 'Components/Label',
	component: HlmLabel,
	decorators: [
		moduleMetadata({ imports: [HlmLabelImports, HlmCheckboxImports] }),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<div class="flex gap-2">
				<hlm-checkbox inputId="terms" />
				<label hlmLabel for="terms">Accept terms and conditions</label>
			</div>
		`,
	}),
});

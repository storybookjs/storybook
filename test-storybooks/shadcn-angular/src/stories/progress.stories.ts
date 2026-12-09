import { HlmProgress, HlmProgressImports } from '@spartan-ng/helm/progress';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/**
 * Displays an indicator showing the completion progress of a task, typically displayed as a
 * progress bar.
 */
const meta = preview.meta({
	title: 'Components/Progress',
	component: HlmProgress,
	decorators: [
		moduleMetadata({ imports: [HlmProgressImports] }),
	],
});

export const Indeterminate = meta.story({
	render: () => ({
		template: `
			<hlm-progress class="w-80">
				<hlm-progress-indicator />
			</hlm-progress>
		`,
	}),
});

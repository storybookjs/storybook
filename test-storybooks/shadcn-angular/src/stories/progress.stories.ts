import { Component, OnInit } from '@angular/core';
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

// It uses `ngOnInit`, which only a component can: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-progress-preview',
	imports: [HlmProgressImports],
	template: `
		<hlm-progress class="w-80" [value]="value">
			<hlm-progress-indicator />
		</hlm-progress>
	`,
})
class ProgressPreview implements OnInit {
	public value = 15;

	ngOnInit() {
		setTimeout(() => (this.value = 65), 2000);
	}
}

export const Demo = meta.story({
	decorators: [moduleMetadata({ imports: [ProgressPreview] })],
	render: () => ({
		template: `
			<spartan-progress-preview />
		`,
	}),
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

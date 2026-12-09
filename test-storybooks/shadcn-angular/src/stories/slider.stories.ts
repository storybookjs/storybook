import { Component, signal } from '@angular/core';
import { FormField, FormRoot, form, required } from '@angular/forms/signals';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmSlider, HlmSliderImports } from '@spartan-ng/helm/slider';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** An input where the user selects a value from within a given range. */
const meta = preview.meta({
	title: 'Components/Slider',
	component: HlmSlider,
	decorators: [
		moduleMetadata({ imports: [HlmSliderImports, HlmLabel] }),
	],
});

export const Demo = meta.story({
	render: () => ({
		props: {
			value: signal([75]),
		},
		template: `
			<hlm-slider [(value)]="value" />
		`,
	}),
});

/** Use an array with two values for a range slider. */
export const Range = meta.story({
	render: () => ({
		props: {
			value: signal([25, 50]),
		},
		template: `
			<hlm-slider [(value)]="value" />
		`,
	}),
});

/** Use an array with multiple values for multiple thumbs. */
export const MultipleThumbs = meta.story({
	render: () => ({
		props: {
			value: signal([10, 20, 70]),
		},
		template: `
			<hlm-slider [(value)]="value" />
		`,
	}),
});

/** Use `orientation="vertical"` for a vertical slider. */
export const Vertical = meta.story({
	render: () => ({
		props: {
			value: signal([50]),
			value2: signal([25]),
		},
		template: `
			<hlm-slider [(value)]="value" orientation="vertical" />
			<hlm-slider [(value)]="value2" orientation="vertical" />
		`,
	}),
});

/** Use the `disabled` input to disable the slider. */
export const Disabled = meta.story({
	render: () => ({
		props: {
			value: signal([50]),
		},
		template: `
			<hlm-slider [(value)]="value" [disabled]="true" />
		`,
	}),
});

export const Ticks = meta.story({
	render: () => ({
		props: {
			value: signal([50]),
		},
		template: `
			<hlm-slider [(value)]="value" [showTicks]="true" />
		`,
	}),
});

export const TicksWithLabel = meta.story({
	name: 'Ticks with label',
	render: () => ({
		props: {
			value: signal([50]),
		},
		template: `
			<div class="flex flex-col gap-2">
				<label hlmLabel for="volume">Volume</label>
				<hlm-slider id="volume" [(value)]="value" [showTicks]="true" />
			</div>
		`,
	}),
});

/** Use `minStepsBetweenThumbs` to avoid thumbs with equal values. */
export const PreventThumbOverlap = meta.story({
	name: 'Prevent thumb overlap',
	render: () => ({
		props: {
			value: signal([20, 50]),
		},
		template: `
			<hlm-slider [(value)]="value" [step]="10" [minStepsBetweenThumbs]="1" />
		`,
	}),
});

/**
 * Use `draggableRange` to enable moving all thumbs together when dragging by the selected range.
 */
export const DraggableRange = meta.story({
	render: () => ({
		props: {
			value: signal([25, 50]),
		},
		template: `
			<hlm-slider [(value)]="value" [draggableRange]="true" />
		`,
	}),
});

/** Use `draggableRangeOnly` in pair with `draggableRange` to allow only dragging the range. */
export const DraggableRangeOnly = meta.story({
	render: () => ({
		props: {
			value: signal([25, 50]),
		},
		template: `
			<hlm-slider [(value)]="value" [draggableRange]="true" [draggableRangeOnly]="true" />
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-slider-form',
	imports: [HlmSliderImports, FormRoot, FormField, HlmButtonImports, HlmFieldImports],
	host: { class: 'w-full max-w-xs' },
	template: `
		<form [formRoot]="form">
			<hlm-field-group>
				<hlm-field>
					<label hlmFieldLabel for="volume">Volume</label>
					<hlm-slider id="volume" [formField]="form.volume" />
					<p hlmFieldDescription>Set your speaker volume.</p>
				</hlm-field>
				<hlm-field orientation="horizontal">
					<button hlmBtn type="submit">Submit</button>
				</hlm-field>
			</hlm-field-group>
		</form>
	`,
})
class SliderForm {
	protected readonly _model = signal<{ volume: number[] }>({ volume: [25] });

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.volume, { message: 'Volume is required' });
		},
		{
			submission: {
				action: async () => {
					const model = this._model();
					console.log(model);
				},
			},
		},
	);
}

export const Form = meta.story({
	decorators: [moduleMetadata({ imports: [SliderForm] })],
	render: () => ({
		template: `
			<spartan-slider-form />
		`,
	}),
});

import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { FormField, FormRoot, form, required } from '@angular/forms/signals';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideBold, lucideBookmark, lucideHeart, lucideItalic, lucideStar, lucideUnderline } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmToggleGroup, HlmToggleGroupImports } from '@spartan-ng/helm/toggle-group';
import { hlmCode } from '@spartan-ng/helm/typography';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** A group of toggle buttons. */
const meta = preview.meta({
	title: 'Components/Toggle Group',
	component: HlmToggleGroup,
	decorators: [
		moduleMetadata({
			imports: [HlmToggleGroupImports, NgIcon],
			providers: [provideIcons({ lucideBold, lucideItalic, lucideUnderline })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<hlm-toggle-group type="multiple" variant="outline">
				<button hlmToggleGroupItem value="bold" aria-label="Toggle bold">
					<ng-icon name="lucideBold" />
				</button>
				<button hlmToggleGroupItem value="italic" aria-label="Toggle italic">
					<ng-icon name="lucideItalic" />
				</button>
				<button hlmToggleGroupItem value="underline" aria-label="Toggle underline">
					<ng-icon name="lucideUnderline" />
				</button>
			</hlm-toggle-group>
		`,
	}),
});

/** Use `variant="outline"` for an outline style. */
export const Outline = meta.story({
	render: () => ({
		template: `
			<hlm-toggle-group variant="outline" value="all">
				<button hlmToggleGroupItem value="all" aria-label="Toggle all">All</button>
				<button hlmToggleGroupItem value="missed" aria-label="Toggle missed">Missed</button>
			</hlm-toggle-group>
		`,
	}),
});

/** Use the `size` prop to change the size of the toggle group. */
export const Size = meta.story({
	render: () => ({
		template: `
			<div class="flex flex-col gap-4">
				<hlm-toggle-group type="single" size="sm" variant="outline" value="top">
					<button hlmToggleGroupItem value="top" aria-label="Toggle top">Top</button>
					<button hlmToggleGroupItem value="bottom" aria-label="Toggle bottom">Bottom</button>
					<button hlmToggleGroupItem value="left" aria-label="Toggle left">Left</button>
					<button hlmToggleGroupItem value="right" aria-label="Toggle right">Right</button>
				</hlm-toggle-group>
				<hlm-toggle-group type="single" variant="outline" value="top">
					<button hlmToggleGroupItem value="top" aria-label="Toggle top">Top</button>
					<button hlmToggleGroupItem value="bottom" aria-label="Toggle bottom">Bottom</button>
					<button hlmToggleGroupItem value="left" aria-label="Toggle left">Left</button>
					<button hlmToggleGroupItem value="right" aria-label="Toggle right">Right</button>
				</hlm-toggle-group>
			</div>
		`,
	}),
});

/** Use `spacing="2"` to add spacing between toggle group items. */
export const Spacing = meta.story({
	render: () => ({
		template: `
			<hlm-toggle-group type="single" size="sm" variant="outline" spacing="2" value="top">
				<button hlmToggleGroupItem value="top" aria-label="Toggle top">Top</button>
				<button hlmToggleGroupItem value="bottom" aria-label="Toggle bottom">Bottom</button>
				<button hlmToggleGroupItem value="left" aria-label="Toggle left">Left</button>
				<button hlmToggleGroupItem value="right" aria-label="Toggle right">Right</button>
			</hlm-toggle-group>
		`,
	}),
});

/** Use `orientation="vertical"` for vertical toggle groups. */
export const Vertical = meta.story({
	render: () => ({
		template: `
			<hlm-toggle-group type="multiple" orientation="vertical" spacing="1" [value]="['bold', 'italic']">
				<button hlmToggleGroupItem value="bold" aria-label="Toggle bold">
					<ng-icon name="lucideBold" />
				</button>

				<button hlmToggleGroupItem value="italic" aria-label="Toggle italic">
					<ng-icon name="lucideItalic" />
				</button>

				<button hlmToggleGroupItem value="underline" aria-label="Toggle underline">
					<ng-icon name="lucideUnderline" />
				</button>
			</hlm-toggle-group>
		`,
	}),
});

export const Disabled = meta.story({
	render: () => ({
		template: `
			<hlm-toggle-group type="multiple" disabled>
				<button hlmToggleGroupItem value="bold" aria-label="Toggle bold">
					<ng-icon name="lucideBold" />
				</button>

				<button hlmToggleGroupItem value="italic" aria-label="Toggle italic">
					<ng-icon name="lucideItalic" />
				</button>

				<button hlmToggleGroupItem value="underline" aria-label="Toggle underline">
					<ng-icon name="lucideUnderline" />
				</button>
			</hlm-toggle-group>
		`,
	}),
});

// It draws components of its own file: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-toggle-group-custom',
	imports: [HlmToggleGroupImports, HlmFieldImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	template: `
		<hlm-field>
			<label hlmFieldLabel>Font Weight</label>
			<hlm-toggle-group variant="outline" value="all" spacing="2" size="lg" [(value)]="fontWeight">
				@for (weight of fontWeights; track $index) {
					<button
						hlmToggleGroupItem
						[value]="weight.value"
						[attr.aria-label]="weight.label"
						class="flex size-16 flex-col items-center justify-center rounded-xl"
					>
						<span class="text-2xl leading-none" [class]="weight.class">Aa</span>
						<span class="text-muted-foreground text-xs">{{ weight.label }}</span>
					</button>
				}
			</hlm-toggle-group>
			<hlm-field-description>
				Use
				<code class="${hlmCode}">font-{{ fontWeight() }}</code>
				to set the font weight.
			</hlm-field-description>
		</hlm-field>
	`,
})
class ToggleGroupCustomPreview {
	public fontWeights = [
		{ label: 'Light', value: 'light', class: 'font-light' },
		{ label: 'Normal', value: 'normal', class: 'font-normal' },
		{ label: 'Medium', value: 'medium', class: 'font-medium' },
		{ label: 'Bold', value: 'bold', class: 'font-bold' },
	];

	public fontWeight = signal('normal');
}

export const Custom = meta.story({
	decorators: [moduleMetadata({ imports: [ToggleGroupCustomPreview] })],
	render: () => ({
		template: `
			<spartan-toggle-group-custom />
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-toggle-group-form',
	imports: [HlmToggleGroupImports, HlmButtonImports, NgIcon, FormRoot, FormField],
	providers: [provideIcons({ lucideStar, lucideHeart, lucideBookmark })],
	changeDetection: ChangeDetectionStrategy.OnPush,
	template: `
		<form class="space-y-6" [formRoot]="form">
			<hlm-toggle-group [formField]="form.action" type="single" variant="outline" spacing="2" size="sm">
				<button
					hlmToggleGroupItem
					value="star"
					aria-label="Toggle star"
					class="data-[state=on]:bg-transparent data-[state=on]:*:[ng-icon]:*:[svg]:fill-yellow-500 data-[state=on]:*:[ng-icon]:*:[svg]:stroke-yellow-500"
				>
					<ng-icon name="lucideStar" />
					Star
				</button>
				<button
					hlmToggleGroupItem
					value="heart"
					aria-label="Toggle heart"
					class="data-[state=on]:bg-transparent data-[state=on]:*:[ng-icon]:*:[svg]:fill-red-500 data-[state=on]:*:[ng-icon]:*:[svg]:stroke-red-500"
				>
					<ng-icon name="lucideHeart" />
					Heart
				</button>
				<button
					hlmToggleGroupItem
					value="bookmark"
					aria-label="Toggle bookmark"
					class="data-[state=on]:bg-transparent data-[state=on]:*:[ng-icon]:*:[svg]:fill-blue-500 data-[state=on]:*:[ng-icon]:*:[svg]:stroke-blue-500"
				>
					<ng-icon name="lucideBookmark" />
					Bookmark
				</button>
			</hlm-toggle-group>

			<button hlmBtn type="submit">Submit</button>
		</form>
	`,
})
class ToggleGroupSpacingForm {
	protected readonly _model = signal({
		action: 'star',
	});

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.action, { message: 'Please select an action' });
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
	decorators: [moduleMetadata({ imports: [ToggleGroupSpacingForm] })],
	render: () => ({
		template: `
			<spartan-toggle-group-form />
		`,
	}),
});

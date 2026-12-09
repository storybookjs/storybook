import { Component, signal } from '@angular/core';
import { FormField, FormRoot, form, required } from '@angular/forms/signals';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCitrus } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmSelect, HlmSelectImports } from '@spartan-ng/helm/select';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Select a value from a list of options. */
const meta = preview.meta({
	title: 'Components/Select',
	component: HlmSelect,
	decorators: [
		moduleMetadata({
			imports: [HlmSelectImports, HlmFieldImports, NgIcon],
			providers: [provideIcons({ lucideCitrus })],
		}),
	],
});

export const Demo = meta.story({
	render: () => {
		const items = [
			{ label: 'Apple', value: 'apple' },
			{ label: 'Banana', value: 'banana' },
			{ label: 'Blueberry', value: 'blueberry' },
			{ label: 'Grapes', value: 'grapes' },
			{ label: 'Pineapple', value: 'pineapple' },
		];
		const itemToString = (value: string) => items.find((item) => item.value === value)?.label || '';
		return {
			props: {
				items,
				itemToString,
			},
			template: `
				<hlm-select [itemToString]="itemToString">
					<hlm-select-trigger class="w-56">
						<hlm-select-value placeholder="Select a fruit" />
					</hlm-select-trigger>
					<hlm-select-content *hlmSelectPortal>
						<hlm-select-group>
							<hlm-select-label>Fruits</hlm-select-label>
							@for (item of items; track item.value) {
								<hlm-select-item [value]="item.value">{{ item.label }}</hlm-select-item>
							}
						</hlm-select-group>
					</hlm-select-content>
				</hlm-select>
			`,
		};
	},
});

export const Groups = meta.story({
	render: () => ({
		template: `
			<hlm-select>
				<hlm-select-trigger class="w-56">
					<hlm-select-value placeholder="Select a fruit" />
				</hlm-select-trigger>
				<hlm-select-content *hlmSelectPortal>
					<hlm-select-group>
						<hlm-select-label>Fruits</hlm-select-label>
						<hlm-select-item [value]="fruit">Apple</hlm-select-item>
						<hlm-select-item [value]="fruit">Banana</hlm-select-item>
						<hlm-select-item [value]="fruit">Blueberry</hlm-select-item>
						<hlm-select-item [value]="fruit">Grapes</hlm-select-item>
						<hlm-select-item [value]="fruit">Pineapple</hlm-select-item>
					</hlm-select-group>
					<hlm-select-separator />
					<hlm-select-group>
						<hlm-select-label>Vegetables</hlm-select-label>
						<hlm-select-item [value]="vegetable">Carrot</hlm-select-item>
						<hlm-select-item [value]="vegetable">Broccoli</hlm-select-item>
						<hlm-select-item [value]="vegetable">Spinach</hlm-select-item>
					</hlm-select-group>
				</hlm-select-content>
			</hlm-select>
		`,
	}),
});

export const Multiple = meta.story({
	render: () => ({
		template: `
			<hlm-select-multiple>
				<hlm-select-trigger class="w-56">
					<hlm-select-placeholder>Select fruits</hlm-select-placeholder>
					<ng-template hlmSelectValues let-values>
						<hlm-select-values-content>
							{{ values[0].label }}
							@if (values.length > 1) {
								(+{{ values.length - 1 }} more)
							}
						</hlm-select-values-content>
					</ng-template>
				</hlm-select-trigger>
				<hlm-select-content *hlmSelectPortal>
					<hlm-select-group>
						<hlm-select-label>Fruits</hlm-select-label>
						<hlm-select-item [value]="item">Apple</hlm-select-item>
						<hlm-select-item [value]="item">Banana</hlm-select-item>
						<hlm-select-item [value]="item">Blueberry</hlm-select-item>
						<hlm-select-item [value]="item">Grapes</hlm-select-item>
						<hlm-select-item [value]="item">Pineapple</hlm-select-item>
					</hlm-select-group>
				</hlm-select-content>
			</hlm-select-multiple>
		`,
	}),
});

export const Scrollable = meta.story({
	render: () => {
		const timezones = [
			{
				group: 'North America',
				options: [
					{ label: 'Eastern Standard Time', value: 'est' },
					{ label: 'Central Standard Time', value: 'cst' },
					{ label: 'Mountain Standard Time', value: 'mst' },
					{ label: 'Pacific Standard Time', value: 'pst' },
					{ label: 'Alaska Standard Time', value: 'akst' },
					{ label: 'Hawaii Standard Time', value: 'hst' },
				],
			},
			{
				group: 'Europe & Africa',
				options: [
					{ label: 'Greenwich Mean Time', value: 'gmt' },
					{ label: 'Central European Time', value: 'cet' },
					{ label: 'Eastern European Time', value: 'eet' },
					{ label: 'Western European Summer Time', value: 'west' },
					{ label: 'Central Africa Time', value: 'cat' },
					{ label: 'East Africa Time', value: 'eat' },
				],
			},
			{
				group: 'Asia',
				options: [
					{ label: 'Moscow Time', value: 'msk' },
					{ label: 'India Standard Time', value: 'ist' },
					{ label: 'China Standard Time', value: 'cst_china' },
					{ label: 'Japan Standard Time', value: 'jst' },
					{ label: 'Korea Standard Time', value: 'kst' },
					{ label: 'Indonesia Central Standard Time', value: 'ist_indonesia' },
				],
			},
			{
				group: 'Australia & Pacific',
				options: [
					{ label: 'Australian Western Standard Time', value: 'awst' },
					{ label: 'Australian Central Standard Time', value: 'acst' },
					{ label: 'Australian Eastern Standard Time', value: 'aest' },
					{ label: 'New Zealand Standard Time', value: 'nzst' },
					{ label: 'Fiji Time', value: 'fjt' },
				],
			},
			{
				group: 'South America',
				options: [
					{ label: 'Argentina Time', value: 'art' },
					{ label: 'Bolivia Time', value: 'bot' },
					{ label: 'Brasilia Time', value: 'brt' },
					{ label: 'Chile Standard Time', value: 'clt' },
				],
			},
		];
		const itemToString = (value: string) =>
			timezones.flatMap((group) => group.options).find((option) => option.value === value)?.label || '';
		return {
			props: {
				timezones,
				itemToString,
			},
			template: `
				<hlm-select [itemToString]="itemToString">
					<hlm-select-trigger class="w-80">
						<hlm-select-value placeholder="Select a time zone" />
					</hlm-select-trigger>
					<hlm-select-content *hlmSelectPortal showScroll class="max-h-96">
						@for (timezone of timezones; track $index) {
							<hlm-select-group>
								<hlm-select-label>{{ timezone.group }}</hlm-select-label>
								@for (option of timezone.options; track $index) {
									<hlm-select-item [value]="option.value">{{ option.label }}</hlm-select-item>
								}
							</hlm-select-group>
						}
					</hlm-select-content>
				</hlm-select>
			`,
		};
	},
});

export const Disabled = meta.story({
	render: () => ({
		template: `
			<hlm-select disabled>
				<hlm-select-trigger class="w-56">
					<hlm-select-value placeholder="Select a fruit" />
				</hlm-select-trigger>
				<hlm-select-content *hlmSelectPortal>
					<hlm-select-group>
						<hlm-select-label>Fruits</hlm-select-label>
						<hlm-select-item value="apple">Apple</hlm-select-item>
						<hlm-select-item value="banana">Banana</hlm-select-item>
						<hlm-select-item value="blueberry">Blueberry</hlm-select-item>
						<hlm-select-item value="grapes">Grapes</hlm-select-item>
						<hlm-select-item value="pineapple">Pineapple</hlm-select-item>
					</hlm-select-group>
				</hlm-select-content>
			</hlm-select>
		`,
	}),
});

export const Invalid = meta.story({
	render: () => ({
		template: `
			<hlm-field forceInvalid class="w-56">
				<label hlmFieldLabel for="select-invalid">Fruit</label>
				<hlm-select>
					<hlm-select-trigger forceInvalid buttonId="select-invalid" class="w-full">
						<hlm-select-value placeholder="Select a fruit" />
					</hlm-select-trigger>
					<hlm-select-content *hlmSelectPortal>
						<hlm-select-group>
							<hlm-select-label>Fruits</hlm-select-label>
							<hlm-select-item value="apple">Apple</hlm-select-item>
							<hlm-select-item value="banana">Banana</hlm-select-item>
							<hlm-select-item value="blueberry">Blueberry</hlm-select-item>
							<hlm-select-item value="grapes">Grapes</hlm-select-item>
							<hlm-select-item value="pineapple">Pineapple</hlm-select-item>
						</hlm-select-group>
					</hlm-select-content>
				</hlm-select>
				<hlm-field-error>Please select a fruit.</hlm-field-error>
			</hlm-field>
		`,
	}),
});

export const ObjectValues = meta.story({
	name: 'Object values',
	render: () => ({
		template: `
			<hlm-select>
				<hlm-select-trigger class="w-72">
					<hlm-select-placeholder>Select a shipping method</hlm-select-placeholder>
					<ng-template hlmSelectValueTemplate let-value>
						<div class="flex items-baseline gap-0.5">
							<span>{{ value.name }}</span>
							<span class="text-muted-foreground text-xs">({{ value.price }})</span>
						</div>
					</ng-template>
				</hlm-select-trigger>
				<hlm-select-content *hlmSelectPortal>
					<hlm-select-group>
						<hlm-select-item [value]="method">
							<div class="flex flex-col gap-0.5">
								<div class="flex items-baseline gap-0.5">
									<span>Standard</span>
									<span class="text-muted-foreground text-xs">($4.99)</span>
								</div>
								<span class="text-muted-foreground text-xs">Delivers in 4-6 business days</span>
							</div>
						</hlm-select-item>
						<hlm-select-item [value]="method">
							<div class="flex flex-col gap-0.5">
								<div class="flex items-baseline gap-0.5">
									<span>Express</span>
									<span class="text-muted-foreground text-xs">($9.99)</span>
								</div>
								<span class="text-muted-foreground text-xs">Delivers in 2-3 business days</span>
							</div>
						</hlm-select-item>
						<hlm-select-item [value]="method">
							<div class="flex flex-col gap-0.5">
								<div class="flex items-baseline gap-0.5">
									<span>Overnight</span>
									<span class="text-muted-foreground text-xs">($19.99)</span>
								</div>
								<span class="text-muted-foreground text-xs">Delivers next business day</span>
							</div>
						</hlm-select-item>
					</hlm-select-group>
				</hlm-select-content>
			</hlm-select>
		`,
	}),
});

/**
 * Use `hlm-select-placeholder` to display a custom placeholder when no value is selected. If you
 * only display a text as placeholder, you can also use the `placeholder` input on
 * `hlm-select-value` .
 */
export const Placeholder = meta.story({
	render: () => ({
		template: `
			<hlm-select>
				<hlm-select-trigger class="w-56">
					<hlm-select-placeholder>
						<ng-icon name="lucideCitrus" />
						Select a fruit
					</hlm-select-placeholder>
					<hlm-select-value />
				</hlm-select-trigger>
				<hlm-select-content *hlmSelectPortal>
					<hlm-select-group>
						<hlm-select-label>Fruits</hlm-select-label>
						<hlm-select-item [value]="fruit">Apple</hlm-select-item>
						<hlm-select-item [value]="fruit">Banana</hlm-select-item>
						<hlm-select-item [value]="fruit">Blueberry</hlm-select-item>
						<hlm-select-item [value]="fruit">Grapes</hlm-select-item>
						<hlm-select-item [value]="fruit">Pineapple</hlm-select-item>
					</hlm-select-group>
				</hlm-select-content>
			</hlm-select>
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-select-form-preview',
	imports: [HlmFieldImports, HlmSelectImports, HlmButtonImports, FormRoot, FormField],
	host: {
		class: 'w-full max-w-xs',
	},
	template: `
		<form [formRoot]="form">
			<hlm-field-group>
				<hlm-field>
					<label hlmFieldLabel for="fruit">Fruit</label>
					<hlm-select [formField]="form.fruit" [itemToString]="itemToString">
						<hlm-select-trigger buttonId="fruit" class="w-56">
							<hlm-select-value placeholder="Select a fruit" />
						</hlm-select-trigger>
						<hlm-select-content *hlmSelectPortal>
							<hlm-select-group>
								<hlm-select-label>Fruits</hlm-select-label>
								@for (item of items; track item.value) {
									<hlm-select-item [value]="item.value">{{ item.label }}</hlm-select-item>
								}
							</hlm-select-group>
						</hlm-select-content>
					</hlm-select>
				</hlm-field>
				<hlm-field orientation="horizontal">
					<button type="submit" hlmBtn>Submit</button>
				</hlm-field>
			</hlm-field-group>
		</form>
	`,
})
class SelectFormPreview {
	protected readonly _model = signal<{ fruit: string | null }>({ fruit: null });

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.fruit, { message: 'Please select a fruit' });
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

	public readonly items = [
		{ label: 'Apple', value: 'apple' },
		{ label: 'Banana', value: 'banana' },
		{ label: 'Blueberry', value: 'blueberry' },
		{ label: 'Grapes', value: 'grapes' },
		{ label: 'Pineapple', value: 'pineapple' },
	];
	public readonly itemToString = (value: string) => this.items.find((item) => item.value === value)?.label || '';
}

export const Form = meta.story({
	decorators: [moduleMetadata({ imports: [SelectFormPreview] })],
	render: () => ({
		template: `
			<spartan-select-form-preview />
		`,
	}),
});

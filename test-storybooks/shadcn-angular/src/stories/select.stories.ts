import { signal } from '@angular/core';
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
			imports: [HlmSelectImports, HlmFieldImports, NgIcon, HlmButtonImports, FormRoot, FormField],
			providers: [provideIcons({ lucideCitrus })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		props: {
			itemToString: (value: string) => this.items.find((item) => item.value === value)?.label || '',
		},
		template: `
			<hlm-select [itemToString]="itemToString">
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
	render: () => ({
		props: {
			itemToString: (value: string) =>
					this.timezones.flatMap((group) => group.options).find((option) => option.value === value)?.label || '',
		},
		template: `
			<hlm-select [itemToString]="itemToString">
				<hlm-select-trigger class="w-80">
					<hlm-select-value placeholder="Select a time zone" />
				</hlm-select-trigger>
				<hlm-select-content *hlmSelectPortal showScroll class="max-h-96">
					<hlm-select-group>
						<hlm-select-label>North America</hlm-select-label>
						<hlm-select-item value="est">Eastern Standard Time</hlm-select-item>
						<hlm-select-item value="cst">Central Standard Time</hlm-select-item>
						<hlm-select-item value="mst">Mountain Standard Time</hlm-select-item>
						<hlm-select-item value="pst">Pacific Standard Time</hlm-select-item>
						<hlm-select-item value="akst">Alaska Standard Time</hlm-select-item>
						<hlm-select-item value="hst">Hawaii Standard Time</hlm-select-item>
					</hlm-select-group>
					<hlm-select-group>
						<hlm-select-label>Europe &amp; Africa</hlm-select-label>
						<hlm-select-item value="gmt">Greenwich Mean Time</hlm-select-item>
						<hlm-select-item value="cet">Central European Time</hlm-select-item>
						<hlm-select-item value="eet">Eastern European Time</hlm-select-item>
						<hlm-select-item value="west">Western European Summer Time</hlm-select-item>
						<hlm-select-item value="cat">Central Africa Time</hlm-select-item>
						<hlm-select-item value="eat">East Africa Time</hlm-select-item>
					</hlm-select-group>
					<hlm-select-group>
						<hlm-select-label>Asia</hlm-select-label>
						<hlm-select-item value="msk">Moscow Time</hlm-select-item>
						<hlm-select-item value="ist">India Standard Time</hlm-select-item>
						<hlm-select-item value="cst_china">China Standard Time</hlm-select-item>
						<hlm-select-item value="jst">Japan Standard Time</hlm-select-item>
						<hlm-select-item value="kst">Korea Standard Time</hlm-select-item>
						<hlm-select-item value="ist_indonesia">Indonesia Central Standard Time</hlm-select-item>
					</hlm-select-group>
					<hlm-select-group>
						<hlm-select-label>Australia &amp; Pacific</hlm-select-label>
						<hlm-select-item value="awst">Australian Western Standard Time</hlm-select-item>
						<hlm-select-item value="acst">Australian Central Standard Time</hlm-select-item>
						<hlm-select-item value="aest">Australian Eastern Standard Time</hlm-select-item>
						<hlm-select-item value="nzst">New Zealand Standard Time</hlm-select-item>
						<hlm-select-item value="fjt">Fiji Time</hlm-select-item>
					</hlm-select-group>
					<hlm-select-group>
						<hlm-select-label>South America</hlm-select-label>
						<hlm-select-item value="art">Argentina Time</hlm-select-item>
						<hlm-select-item value="bot">Bolivia Time</hlm-select-item>
						<hlm-select-item value="brt">Brasilia Time</hlm-select-item>
						<hlm-select-item value="clt">Chile Standard Time</hlm-select-item>
					</hlm-select-group>
				</hlm-select-content>
			</hlm-select>
		`,
	}),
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

export const Form = meta.story({
	render: () => {
		const _model = signal<{ fruit: string | null }>({ fruit: null });
		const form = form(
				_model,
				(schemaPath) => {
					required(schemaPath.fruit, { message: 'Please select a fruit' });
				},
				{
					submission: {
						action: async () => {
							const model = _model();
							console.log(model);
						},
					},
				},
			);
		return {
			props: {
				itemToString: (value: string) => this.items.find((item) => item.value === value)?.label || '',
				_model,
				form,
			},
			template: `
				<div class="w-full max-w-xs">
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
											<hlm-select-item value="apple">Apple</hlm-select-item>
											<hlm-select-item value="banana">Banana</hlm-select-item>
											<hlm-select-item value="blueberry">Blueberry</hlm-select-item>
											<hlm-select-item value="grapes">Grapes</hlm-select-item>
											<hlm-select-item value="pineapple">Pineapple</hlm-select-item>
										</hlm-select-group>
									</hlm-select-content>
								</hlm-select>
							</hlm-field>
							<hlm-field orientation="horizontal">
								<button type="submit" hlmBtn>Submit</button>
							</hlm-field>
						</hlm-field-group>
					</form>
				</div>
			`,
		};
	},
});

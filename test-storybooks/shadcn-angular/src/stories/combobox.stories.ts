import { ChangeDetectionStrategy, Component, computed, resource, signal } from '@angular/core';
import { FormField, FormRoot, form, minLength, required } from '@angular/forms/signals';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEarth, lucideGlobe } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCombobox, HlmComboboxImports } from '@spartan-ng/helm/combobox';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputGroupAddon } from '@spartan-ng/helm/input-group';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** An input combined with a list of predefined items to select. */
const meta = preview.meta({
	title: 'Components/Combobox',
	component: HlmCombobox,
	decorators: [
		moduleMetadata({
			imports: [HlmComboboxImports, HlmInputGroupAddon, NgIcon, HlmFieldImports],
			providers: [provideIcons({ lucideEarth, lucideGlobe })],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		template: `
			<hlm-combobox>
				<hlm-combobox-input placeholder="Select a framework" />
				<hlm-combobox-content *hlmComboboxPortal>
					<hlm-combobox-empty>No items found.</hlm-combobox-empty>
					<div hlmComboboxList>
						<hlm-combobox-item [value]="framework">AnalogJs</hlm-combobox-item>
						<hlm-combobox-item [value]="framework">Angular</hlm-combobox-item>
						<hlm-combobox-item [value]="framework">Vue</hlm-combobox-item>
						<hlm-combobox-item [value]="framework">Nuxt</hlm-combobox-item>
						<hlm-combobox-item [value]="framework">React</hlm-combobox-item>
						<hlm-combobox-item [value]="framework">NextJs</hlm-combobox-item>
					</div>
				</hlm-combobox-content>
			</hlm-combobox>
		`,
	}),
});

export const MultipleSelect = meta.story({
	name: 'Multiple select',
	render: () => ({
		props: {
			values: signal(['Angular']),
		},
		template: `
			<hlm-combobox-multiple [(value)]="values">
				<hlm-combobox-chips class="max-w-xs">
					<ng-template hlmComboboxValues let-values>
						@for (value of values; track $index) {
							<hlm-combobox-chip [value]="value">{{ value }}</hlm-combobox-chip>
						}
					</ng-template>

					<input hlmComboboxChipInput />
				</hlm-combobox-chips>
				<hlm-combobox-content *hlmComboboxPortal>
					<hlm-combobox-empty>No items found.</hlm-combobox-empty>
					<div hlmComboboxList>
						<hlm-combobox-item value="Analog">Analog</hlm-combobox-item>
						<hlm-combobox-item value="Angular">Angular</hlm-combobox-item>
						<hlm-combobox-item value="Next.js">Next.js</hlm-combobox-item>
						<hlm-combobox-item value="SvelteKit">SvelteKit</hlm-combobox-item>
						<hlm-combobox-item value="Nuxt.js">Nuxt.js</hlm-combobox-item>
						<hlm-combobox-item value="Remix">Remix</hlm-combobox-item>
						<hlm-combobox-item value="Astro">Astro</hlm-combobox-item>
					</div>
				</hlm-combobox-content>
			</hlm-combobox-multiple>
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
type Assignee = {
	id: string;
	name: string;
};

@Component({
	selector: 'spartan-combobox-item-to-string-preview',
	imports: [HlmComboboxImports, FormRoot, FormField, HlmButton, HlmFieldImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'w-full max-w-xs' },
	template: `
		<form [formRoot]="form">
			<div hlmFieldGroup>
				<div hlmField>
					<label hlmFieldLabel>Assign reviewer</label>
					<hlm-combobox [(search)]="search" [formField]="form.assignee" [itemToString]="itemToString">
						<hlm-combobox-input placeholder="e.g. Einstein" />
						<hlm-combobox-content *hlmComboboxPortal>
							<hlm-combobox-empty>No items found.</hlm-combobox-empty>
							<div hlmComboboxList>
								@for (assignee of filteredOptions(); track $index) {
									<hlm-combobox-item [value]="assignee.id">{{ assignee.name }}</hlm-combobox-item>
								}
							</div>
						</hlm-combobox-content>
					</hlm-combobox>
				</div>
				<div hlmField orientation="horizontal">
					<button type="submit" hlmBtn [disabled]="form().submitting()">Submit</button>
				</div>
			</div>
		</form>
	`,
})
class ComboboxItemToStringPreview {
	public search = signal('');

	protected readonly _model = signal<{ assignee: string }>({ assignee: '8' });

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.assignee, { message: 'Please select an assignee' });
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

	public itemToString = (assigneeId: string) =>
		this._assignees.find((assignee) => assignee.id === assigneeId)?.name ?? '';

	private readonly _assignees: Assignee[] = [
		{ id: '1', name: 'Marty McFly' },
		{ id: '2', name: 'Doc Brown' },
		{ id: '3', name: 'Biff Tannen' },
		{ id: '4', name: 'George McFly' },
		{ id: '5', name: 'Jennifer Parker' },
		{ id: '6', name: 'Emmett Brown' },
		{ id: '7', name: 'Einstein' },
		{ id: '8', name: 'Clara Clayton' },
		{ id: '9', name: 'Needles' },
		{ id: '10', name: 'Goldie Wilson' },
		{ id: '11', name: 'Marvin Berry' },
		{ id: '12', name: 'Lorraine Baines' },
		{ id: '13', name: 'Strickland' },
	];

	public readonly filteredOptions = computed(() => {
		return this._assignees.filter((assignee) => assignee.name.toLowerCase().includes(this.search().toLowerCase()));
	});
}

/**
 * The `itemToString` function transforms an item object into a display string. For example, it can
 * resolve an `id` value to its corresponding `name` for display.
 */
export const ObjectsItemToString = meta.story({
	name: 'Objects (itemToString)',
	decorators: [moduleMetadata({ imports: [ComboboxItemToStringPreview] })],
	render: () => ({
		template: `
			<spartan-combobox-item-to-string-preview />
		`,
	}),
});

export const WithClearButton = meta.story({
	render: () => ({
		template: `
			<hlm-combobox>
				<hlm-combobox-input placeholder="Select a framework" showClear />
				<hlm-combobox-content *hlmComboboxPortal>
					<hlm-combobox-empty>No items found.</hlm-combobox-empty>
					<div hlmComboboxList>
						<hlm-combobox-item value="Analog">Analog</hlm-combobox-item>
						<hlm-combobox-item value="Angular">Angular</hlm-combobox-item>
						<hlm-combobox-item value="Next.js">Next.js</hlm-combobox-item>
						<hlm-combobox-item value="SvelteKit">SvelteKit</hlm-combobox-item>
						<hlm-combobox-item value="Nuxt.js">Nuxt.js</hlm-combobox-item>
						<hlm-combobox-item value="Remix">Remix</hlm-combobox-item>
						<hlm-combobox-item value="Astro">Astro</hlm-combobox-item>
					</div>
				</hlm-combobox-content>
			</hlm-combobox>
		`,
	}),
});

export const DisabledSingle = meta.story({
	name: 'Disabled (single)',
	render: () => ({
		template: `
			<hlm-combobox disabled>
				<hlm-combobox-input placeholder="Select a framework" />
				<hlm-combobox-content *hlmComboboxPortal>
					<hlm-combobox-empty>No items found.</hlm-combobox-empty>
					<div hlmComboboxList>
						<hlm-combobox-item value="Analog">Analog</hlm-combobox-item>
						<hlm-combobox-item value="Angular">Angular</hlm-combobox-item>
						<hlm-combobox-item value="Next.js">Next.js</hlm-combobox-item>
						<hlm-combobox-item value="SvelteKit">SvelteKit</hlm-combobox-item>
						<hlm-combobox-item value="Nuxt.js">Nuxt.js</hlm-combobox-item>
						<hlm-combobox-item value="Remix">Remix</hlm-combobox-item>
						<hlm-combobox-item value="Astro">Astro</hlm-combobox-item>
					</div>
				</hlm-combobox-content>
			</hlm-combobox>
		`,
	}),
});

export const DisabledMultiple = meta.story({
	name: 'Disabled (multiple)',
	render: () => ({
		props: {
			values: signal(['Analog', 'Astro']),
		},
		template: `
			<hlm-combobox-multiple [(value)]="values" disabled>
				<hlm-combobox-chips class="max-w-xs">
					<ng-template hlmComboboxValues let-values>
						@for (value of values; track $index) {
							<hlm-combobox-chip [value]="value">{{ value }}</hlm-combobox-chip>
						}
					</ng-template>

					<input hlmComboboxChipInput />
				</hlm-combobox-chips>
				<hlm-combobox-content *hlmComboboxPortal>
					<hlm-combobox-empty>No items found.</hlm-combobox-empty>
					<div hlmComboboxList>
						<hlm-combobox-item value="Analog">Analog</hlm-combobox-item>
						<hlm-combobox-item value="Angular">Angular</hlm-combobox-item>
						<hlm-combobox-item value="Next.js">Next.js</hlm-combobox-item>
						<hlm-combobox-item value="SvelteKit">SvelteKit</hlm-combobox-item>
						<hlm-combobox-item value="Nuxt.js">Nuxt.js</hlm-combobox-item>
						<hlm-combobox-item value="Remix">Remix</hlm-combobox-item>
						<hlm-combobox-item value="Astro">Astro</hlm-combobox-item>
					</div>
				</hlm-combobox-content>
			</hlm-combobox-multiple>
		`,
	}),
});

export const AutoHighlightSingle = meta.story({
	name: 'Auto highlight (single)',
	render: () => ({
		template: `
			<hlm-combobox autoHighlight>
				<hlm-combobox-input placeholder="Select a framework" />
				<hlm-combobox-content *hlmComboboxPortal>
					<hlm-combobox-empty>No items found.</hlm-combobox-empty>
					<div hlmComboboxList>
						<hlm-combobox-item [value]="framework">AnalogJs</hlm-combobox-item>
						<hlm-combobox-item [value]="framework">Angular</hlm-combobox-item>
						<hlm-combobox-item [value]="framework">Vue</hlm-combobox-item>
						<hlm-combobox-item [value]="framework">Nuxt</hlm-combobox-item>
						<hlm-combobox-item [value]="framework">React</hlm-combobox-item>
						<hlm-combobox-item [value]="framework">NextJs</hlm-combobox-item>
					</div>
				</hlm-combobox-content>
			</hlm-combobox>
		`,
	}),
});

export const AutoHighlightMultiple = meta.story({
	name: 'Auto highlight (multiple)',
	render: () => ({
		props: {
			values: signal(['Angular']),
		},
		template: `
			<hlm-combobox-multiple [(value)]="values" autoHighlight>
				<hlm-combobox-chips class="max-w-xs">
					<ng-template hlmComboboxValues let-values>
						@for (value of values; track $index) {
							<hlm-combobox-chip [value]="value">{{ value }}</hlm-combobox-chip>
						}
					</ng-template>

					<input hlmComboboxChipInput />
				</hlm-combobox-chips>
				<hlm-combobox-content *hlmComboboxPortal>
					<hlm-combobox-empty>No items found.</hlm-combobox-empty>
					<div hlmComboboxList>
						<hlm-combobox-item value="Analog">Analog</hlm-combobox-item>
						<hlm-combobox-item value="Angular">Angular</hlm-combobox-item>
						<hlm-combobox-item value="Next.js">Next.js</hlm-combobox-item>
						<hlm-combobox-item value="SvelteKit">SvelteKit</hlm-combobox-item>
						<hlm-combobox-item value="Nuxt.js">Nuxt.js</hlm-combobox-item>
						<hlm-combobox-item value="Remix">Remix</hlm-combobox-item>
						<hlm-combobox-item value="Astro">Astro</hlm-combobox-item>
					</div>
				</hlm-combobox-content>
			</hlm-combobox-multiple>
		`,
	}),
});

export const WithGroups = meta.story({
	render: () => ({
		template: `
			<hlm-combobox>
				<hlm-combobox-input placeholder="Select a timezone" />
				<hlm-combobox-content *hlmComboboxPortal>
					<hlm-combobox-empty>No items found.</hlm-combobox-empty>
					<div hlmComboboxList>
						<div hlmComboboxGroup>
							<div hlmComboboxLabel>Americas</div>
							<hlm-combobox-item value="(GMT-5) New York">(GMT-5) New York</hlm-combobox-item>
							<hlm-combobox-item value="(GMT-8) Los Angeles">(GMT-8) Los Angeles</hlm-combobox-item>
							<hlm-combobox-item value="(GMT-6) Chicago">(GMT-6) Chicago</hlm-combobox-item>
							<hlm-combobox-item value="(GMT-5) Toronto">(GMT-5) Toronto</hlm-combobox-item>
							<hlm-combobox-item value="(GMT-8) Vancouver">(GMT-8) Vancouver</hlm-combobox-item>
							<hlm-combobox-item value="(GMT-3) São Paulo">(GMT-3) São Paulo</hlm-combobox-item>
						</div>
						<div hlmComboboxGroup>
							<div hlmComboboxLabel>Europe</div>
							<hlm-combobox-item value="(GMT+0) London">(GMT+0) London</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+1) Paris">(GMT+1) Paris</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+1) Berlin">(GMT+1) Berlin</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+1) Rome">(GMT+1) Rome</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+1) Madrid">(GMT+1) Madrid</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+1) Amsterdam">(GMT+1) Amsterdam</hlm-combobox-item>
						</div>
						<div hlmComboboxGroup>
							<div hlmComboboxLabel>Asia/Pacific</div>
							<hlm-combobox-item value="(GMT+9) Tokyo">(GMT+9) Tokyo</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+8) Shanghai">(GMT+8) Shanghai</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+8) Singapore">(GMT+8) Singapore</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+4) Dubai">(GMT+4) Dubai</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+11) Sydney">(GMT+11) Sydney</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+9) Seoul">(GMT+9) Seoul</hlm-combobox-item>
						</div>
					</div>
				</hlm-combobox-content>
			</hlm-combobox>
		`,
	}),
});

export const WithGroupsAndSeparators = meta.story({
	name: 'With Groups and Separators',
	render: () => ({
		template: `
			<hlm-combobox>
				<hlm-combobox-input placeholder="Select a timezone" />
				<hlm-combobox-content *hlmComboboxPortal>
					<hlm-combobox-empty>No items found.</hlm-combobox-empty>
					<div hlmComboboxList>
						<div hlmComboboxGroup>
							<div hlmComboboxLabel>Americas</div>
							<hlm-combobox-item value="(GMT-5) New York">(GMT-5) New York</hlm-combobox-item>
							<hlm-combobox-item value="(GMT-8) Los Angeles">(GMT-8) Los Angeles</hlm-combobox-item>
							<hlm-combobox-item value="(GMT-6) Chicago">(GMT-6) Chicago</hlm-combobox-item>
							<hlm-combobox-item value="(GMT-5) Toronto">(GMT-5) Toronto</hlm-combobox-item>
							<hlm-combobox-item value="(GMT-8) Vancouver">(GMT-8) Vancouver</hlm-combobox-item>
							<hlm-combobox-item value="(GMT-3) São Paulo">(GMT-3) São Paulo</hlm-combobox-item>
							<div hlmComboboxSeparator></div>
						</div>
						<div hlmComboboxGroup>
							<div hlmComboboxLabel>Europe</div>
							<hlm-combobox-item value="(GMT+0) London">(GMT+0) London</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+1) Paris">(GMT+1) Paris</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+1) Berlin">(GMT+1) Berlin</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+1) Rome">(GMT+1) Rome</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+1) Madrid">(GMT+1) Madrid</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+1) Amsterdam">(GMT+1) Amsterdam</hlm-combobox-item>
							<div hlmComboboxSeparator></div>
						</div>
						<div hlmComboboxGroup>
							<div hlmComboboxLabel>Asia/Pacific</div>
							<hlm-combobox-item value="(GMT+9) Tokyo">(GMT+9) Tokyo</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+8) Shanghai">(GMT+8) Shanghai</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+8) Singapore">(GMT+8) Singapore</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+4) Dubai">(GMT+4) Dubai</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+11) Sydney">(GMT+11) Sydney</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+9) Seoul">(GMT+9) Seoul</hlm-combobox-item>
							<div hlmComboboxSeparator></div>
						</div>
					</div>
				</hlm-combobox-content>
			</hlm-combobox>
		`,
	}),
});

export const WithIconAddon = meta.story({
	render: () => ({
		template: `
			<hlm-combobox>
				<hlm-combobox-input placeholder="Select a timezone">
					<hlm-input-group-addon>
						<ng-icon name="lucideGlobe" />
					</hlm-input-group-addon>
				</hlm-combobox-input>
				<hlm-combobox-content *hlmComboboxPortal>
					<hlm-combobox-empty>No items found.</hlm-combobox-empty>
					<div hlmComboboxList>
						<div hlmComboboxGroup>
							<div hlmComboboxLabel>Americas</div>
							<hlm-combobox-item value="(GMT-5) New York">(GMT-5) New York</hlm-combobox-item>
							<hlm-combobox-item value="(GMT-8) Los Angeles">(GMT-8) Los Angeles</hlm-combobox-item>
							<hlm-combobox-item value="(GMT-6) Chicago">(GMT-6) Chicago</hlm-combobox-item>
							<hlm-combobox-item value="(GMT-5) Toronto">(GMT-5) Toronto</hlm-combobox-item>
							<hlm-combobox-item value="(GMT-8) Vancouver">(GMT-8) Vancouver</hlm-combobox-item>
							<hlm-combobox-item value="(GMT-3) São Paulo">(GMT-3) São Paulo</hlm-combobox-item>
							<div hlmComboboxSeparator></div>
						</div>
						<div hlmComboboxGroup>
							<div hlmComboboxLabel>Europe</div>
							<hlm-combobox-item value="(GMT+0) London">(GMT+0) London</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+1) Paris">(GMT+1) Paris</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+1) Berlin">(GMT+1) Berlin</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+1) Rome">(GMT+1) Rome</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+1) Madrid">(GMT+1) Madrid</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+1) Amsterdam">(GMT+1) Amsterdam</hlm-combobox-item>
							<div hlmComboboxSeparator></div>
						</div>
						<div hlmComboboxGroup>
							<div hlmComboboxLabel>Asia/Pacific</div>
							<hlm-combobox-item value="(GMT+9) Tokyo">(GMT+9) Tokyo</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+8) Shanghai">(GMT+8) Shanghai</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+8) Singapore">(GMT+8) Singapore</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+4) Dubai">(GMT+4) Dubai</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+11) Sydney">(GMT+11) Sydney</hlm-combobox-item>
							<hlm-combobox-item value="(GMT+9) Seoul">(GMT+9) Seoul</hlm-combobox-item>
							<div hlmComboboxSeparator></div>
						</div>
					</div>
				</hlm-combobox-content>
			</hlm-combobox>
		`,
	}),
});

export const Invalid = meta.story({
	render: () => ({
		props: {
			frameworks: ['Analog', 'Angular', 'Next.js', 'SvelteKit', 'Nuxt.js', 'Remix', 'Astro'],
			values: signal<string[]>(['Angular']),
		},
		template: `
			<div class="w-full max-w-xs">
				<hlm-field-group>
					<hlm-field forceInvalid>
						<label hlmFieldLabel>Framework</label>
						<hlm-combobox>
							<hlm-combobox-input forceInvalid placeholder="Select a framework" />
							<hlm-combobox-content *hlmComboboxPortal>
								<hlm-combobox-empty>No items found.</hlm-combobox-empty>
								<div hlmComboboxList>
									<hlm-combobox-item value="Analog">Analog</hlm-combobox-item>
									<hlm-combobox-item value="Angular">Angular</hlm-combobox-item>
									<hlm-combobox-item value="Next.js">Next.js</hlm-combobox-item>
									<hlm-combobox-item value="SvelteKit">SvelteKit</hlm-combobox-item>
									<hlm-combobox-item value="Nuxt.js">Nuxt.js</hlm-combobox-item>
									<hlm-combobox-item value="Remix">Remix</hlm-combobox-item>
									<hlm-combobox-item value="Astro">Astro</hlm-combobox-item>
								</div>
							</hlm-combobox-content>
						</hlm-combobox>
						<hlm-field-error>Please select a framework.</hlm-field-error>
					</hlm-field>

					<hlm-field forceInvalid>
						<label hlmFieldLabel>Frameworks</label>
						<hlm-combobox-multiple [(value)]="values">
							<hlm-combobox-chips forceInvalid class="max-w-xs">
								<ng-template hlmComboboxValues let-values>
									@for (value of values; track $index) {
										<hlm-combobox-chip [value]="value">{{ value }}</hlm-combobox-chip>
									}
								</ng-template>
								<input hlmComboboxChipInput placeholder="Add frameworks" />
							</hlm-combobox-chips>
							<hlm-combobox-content *hlmComboboxPortal>
								<hlm-combobox-empty>No items found.</hlm-combobox-empty>
								<div hlmComboboxList>
									<hlm-combobox-item value="Analog">Analog</hlm-combobox-item>
									<hlm-combobox-item value="Angular">Angular</hlm-combobox-item>
									<hlm-combobox-item value="Next.js">Next.js</hlm-combobox-item>
									<hlm-combobox-item value="SvelteKit">SvelteKit</hlm-combobox-item>
									<hlm-combobox-item value="Nuxt.js">Nuxt.js</hlm-combobox-item>
									<hlm-combobox-item value="Remix">Remix</hlm-combobox-item>
									<hlm-combobox-item value="Astro">Astro</hlm-combobox-item>
								</div>
							</hlm-combobox-content>
						</hlm-combobox-multiple>
						<hlm-field-error>Please select at least one framework.</hlm-field-error>
					</hlm-field>

					<hlm-field forceInvalid>
						<label hlmFieldLabel>Frameworks</label>
						<hlm-combobox>
							<hlm-combobox-trigger forceInvalid class="w-full justify-between">
								<hlm-combobox-value placeholder="Select a framework" />
							</hlm-combobox-trigger>
							<hlm-combobox-content *hlmComboboxPortal>
								<hlm-combobox-input showTrigger="false" placeholder="Search" showClear />
								<hlm-combobox-empty>No items found.</hlm-combobox-empty>
								<div hlmComboboxList>
									<hlm-combobox-item value="Analog">Analog</hlm-combobox-item>
									<hlm-combobox-item value="Angular">Angular</hlm-combobox-item>
									<hlm-combobox-item value="Next.js">Next.js</hlm-combobox-item>
									<hlm-combobox-item value="SvelteKit">SvelteKit</hlm-combobox-item>
									<hlm-combobox-item value="Nuxt.js">Nuxt.js</hlm-combobox-item>
									<hlm-combobox-item value="Remix">Remix</hlm-combobox-item>
									<hlm-combobox-item value="Astro">Astro</hlm-combobox-item>
								</div>
							</hlm-combobox-content>
						</hlm-combobox>
					</hlm-field>
				</hlm-field-group>
			</div>
		`,
	}),
});

export const Popup = meta.story({
	render: () => ({
		props: {
			countries: [
					{ code: 'af', value: 'afghanistan', label: 'Afghanistan', continent: 'Asia' },
					{ code: 'al', value: 'albania', label: 'Albania', continent: 'Europe' },
					{ code: 'dz', value: 'algeria', label: 'Algeria', continent: 'Africa' },
					{ code: 'ad', value: 'andorra', label: 'Andorra', continent: 'Europe' },
					{ code: 'ao', value: 'angola', label: 'Angola', continent: 'Africa' },
					{
						code: 'ar',
						value: 'argentina',
						label: 'Argentina',
						continent: 'South America',
					},
					{ code: 'am', value: 'armenia', label: 'Armenia', continent: 'Asia' },
					{ code: 'au', value: 'australia', label: 'Australia', continent: 'Oceania' },
					{ code: 'at', value: 'austria', label: 'Austria', continent: 'Europe' },
					{ code: 'az', value: 'azerbaijan', label: 'Azerbaijan', continent: 'Asia' },
					{
						code: 'bs',
						value: 'bahamas',
						label: 'Bahamas',
						continent: 'North America',
					},
					{ code: 'bh', value: 'bahrain', label: 'Bahrain', continent: 'Asia' },
					{ code: 'bd', value: 'bangladesh', label: 'Bangladesh', continent: 'Asia' },
					{
						code: 'bb',
						value: 'barbados',
						label: 'Barbados',
						continent: 'North America',
					},
					{ code: 'by', value: 'belarus', label: 'Belarus', continent: 'Europe' },
					{ code: 'be', value: 'belgium', label: 'Belgium', continent: 'Europe' },
					{ code: 'bz', value: 'belize', label: 'Belize', continent: 'North America' },
					{ code: 'bj', value: 'benin', label: 'Benin', continent: 'Africa' },
					{ code: 'bt', value: 'bhutan', label: 'Bhutan', continent: 'Asia' },
					{
						code: 'bo',
						value: 'bolivia',
						label: 'Bolivia',
						continent: 'South America',
					},
					{
						code: 'ba',
						value: 'bosnia-and-herzegovina',
						label: 'Bosnia and Herzegovina',
						continent: 'Europe',
					},
					{ code: 'bw', value: 'botswana', label: 'Botswana', continent: 'Africa' },
					{ code: 'br', value: 'brazil', label: 'Brazil', continent: 'South America' },
					{ code: 'bn', value: 'brunei', label: 'Brunei', continent: 'Asia' },
					{ code: 'bg', value: 'bulgaria', label: 'Bulgaria', continent: 'Europe' },
					{
						code: 'bf',
						value: 'burkina-faso',
						label: 'Burkina Faso',
						continent: 'Africa',
					},
					{ code: 'bi', value: 'burundi', label: 'Burundi', continent: 'Africa' },
					{ code: 'kh', value: 'cambodia', label: 'Cambodia', continent: 'Asia' },
					{ code: 'cm', value: 'cameroon', label: 'Cameroon', continent: 'Africa' },
					{ code: 'ca', value: 'canada', label: 'Canada', continent: 'North America' },
					{ code: 'cv', value: 'cape-verde', label: 'Cape Verde', continent: 'Africa' },
					{
						code: 'cf',
						value: 'central-african-republic',
						label: 'Central African Republic',
						continent: 'Africa',
					},
					{ code: 'td', value: 'chad', label: 'Chad', continent: 'Africa' },
					{ code: 'cl', value: 'chile', label: 'Chile', continent: 'South America' },
					{ code: 'cn', value: 'china', label: 'China', continent: 'Asia' },
					{
						code: 'co',
						value: 'colombia',
						label: 'Colombia',
						continent: 'South America',
					},
					{ code: 'km', value: 'comoros', label: 'Comoros', continent: 'Africa' },
					{ code: 'cg', value: 'congo', label: 'Congo', continent: 'Africa' },
					{
						code: 'cr',
						value: 'costa-rica',
						label: 'Costa Rica',
						continent: 'North America',
					},
					{ code: 'hr', value: 'croatia', label: 'Croatia', continent: 'Europe' },
					{ code: 'cu', value: 'cuba', label: 'Cuba', continent: 'North America' },
					{ code: 'cy', value: 'cyprus', label: 'Cyprus', continent: 'Asia' },
					{
						code: 'cz',
						value: 'czech-republic',
						label: 'Czech Republic',
						continent: 'Europe',
					},
					{ code: 'dk', value: 'denmark', label: 'Denmark', continent: 'Europe' },
					{ code: 'dj', value: 'djibouti', label: 'Djibouti', continent: 'Africa' },
					{
						code: 'dm',
						value: 'dominica',
						label: 'Dominica',
						continent: 'North America',
					},
					{
						code: 'do',
						value: 'dominican-republic',
						label: 'Dominican Republic',
						continent: 'North America',
					},
					{
						code: 'ec',
						value: 'ecuador',
						label: 'Ecuador',
						continent: 'South America',
					},
					{ code: 'eg', value: 'egypt', label: 'Egypt', continent: 'Africa' },
					{
						code: 'sv',
						value: 'el-salvador',
						label: 'El Salvador',
						continent: 'North America',
					},
					{
						code: 'gq',
						value: 'equatorial-guinea',
						label: 'Equatorial Guinea',
						continent: 'Africa',
					},
					{ code: 'er', value: 'eritrea', label: 'Eritrea', continent: 'Africa' },
					{ code: 'ee', value: 'estonia', label: 'Estonia', continent: 'Europe' },
					{ code: 'et', value: 'ethiopia', label: 'Ethiopia', continent: 'Africa' },
					{ code: 'fj', value: 'fiji', label: 'Fiji', continent: 'Oceania' },
					{ code: 'fi', value: 'finland', label: 'Finland', continent: 'Europe' },
					{ code: 'fr', value: 'france', label: 'France', continent: 'Europe' },
					{ code: 'ga', value: 'gabon', label: 'Gabon', continent: 'Africa' },
					{ code: 'gm', value: 'gambia', label: 'Gambia', continent: 'Africa' },
					{ code: 'ge', value: 'georgia', label: 'Georgia', continent: 'Asia' },
					{ code: 'de', value: 'germany', label: 'Germany', continent: 'Europe' },
					{ code: 'gh', value: 'ghana', label: 'Ghana', continent: 'Africa' },
					{ code: 'gr', value: 'greece', label: 'Greece', continent: 'Europe' },
					{
						code: 'gd',
						value: 'grenada',
						label: 'Grenada',
						continent: 'North America',
					},
					{
						code: 'gt',
						value: 'guatemala',
						label: 'Guatemala',
						continent: 'North America',
					},
					{ code: 'gn', value: 'guinea', label: 'Guinea', continent: 'Africa' },
					{
						code: 'gw',
						value: 'guinea-bissau',
						label: 'Guinea-Bissau',
						continent: 'Africa',
					},
					{ code: 'gy', value: 'guyana', label: 'Guyana', continent: 'South America' },
					{ code: 'ht', value: 'haiti', label: 'Haiti', continent: 'North America' },
					{
						code: 'hn',
						value: 'honduras',
						label: 'Honduras',
						continent: 'North America',
					},
					{ code: 'hu', value: 'hungary', label: 'Hungary', continent: 'Europe' },
					{ code: 'is', value: 'iceland', label: 'Iceland', continent: 'Europe' },
					{ code: 'in', value: 'india', label: 'India', continent: 'Asia' },
					{ code: 'id', value: 'indonesia', label: 'Indonesia', continent: 'Asia' },
					{ code: 'ir', value: 'iran', label: 'Iran', continent: 'Asia' },
					{ code: 'iq', value: 'iraq', label: 'Iraq', continent: 'Asia' },
					{ code: 'ie', value: 'ireland', label: 'Ireland', continent: 'Europe' },
					{ code: 'il', value: 'israel', label: 'Israel', continent: 'Asia' },
					{ code: 'it', value: 'italy', label: 'Italy', continent: 'Europe' },
					{
						code: 'jm',
						value: 'jamaica',
						label: 'Jamaica',
						continent: 'North America',
					},
					{ code: 'jp', value: 'japan', label: 'Japan', continent: 'Asia' },
					{ code: 'jo', value: 'jordan', label: 'Jordan', continent: 'Asia' },
					{ code: 'kz', value: 'kazakhstan', label: 'Kazakhstan', continent: 'Asia' },
					{ code: 'ke', value: 'kenya', label: 'Kenya', continent: 'Africa' },
					{ code: 'kw', value: 'kuwait', label: 'Kuwait', continent: 'Asia' },
					{ code: 'kg', value: 'kyrgyzstan', label: 'Kyrgyzstan', continent: 'Asia' },
					{ code: 'la', value: 'laos', label: 'Laos', continent: 'Asia' },
					{ code: 'lv', value: 'latvia', label: 'Latvia', continent: 'Europe' },
					{ code: 'lb', value: 'lebanon', label: 'Lebanon', continent: 'Asia' },
					{ code: 'ls', value: 'lesotho', label: 'Lesotho', continent: 'Africa' },
					{ code: 'lr', value: 'liberia', label: 'Liberia', continent: 'Africa' },
					{ code: 'ly', value: 'libya', label: 'Libya', continent: 'Africa' },
					{
						code: 'li',
						value: 'liechtenstein',
						label: 'Liechtenstein',
						continent: 'Europe',
					},
					{ code: 'lt', value: 'lithuania', label: 'Lithuania', continent: 'Europe' },
					{ code: 'lu', value: 'luxembourg', label: 'Luxembourg', continent: 'Europe' },
					{ code: 'mg', value: 'madagascar', label: 'Madagascar', continent: 'Africa' },
					{ code: 'mw', value: 'malawi', label: 'Malawi', continent: 'Africa' },
					{ code: 'my', value: 'malaysia', label: 'Malaysia', continent: 'Asia' },
					{ code: 'mv', value: 'maldives', label: 'Maldives', continent: 'Asia' },
					{ code: 'ml', value: 'mali', label: 'Mali', continent: 'Africa' },
					{ code: 'mt', value: 'malta', label: 'Malta', continent: 'Europe' },
					{
						code: 'mh',
						value: 'marshall-islands',
						label: 'Marshall Islands',
						continent: 'Oceania',
					},
					{ code: 'mr', value: 'mauritania', label: 'Mauritania', continent: 'Africa' },
					{ code: 'mu', value: 'mauritius', label: 'Mauritius', continent: 'Africa' },
					{ code: 'mx', value: 'mexico', label: 'Mexico', continent: 'North America' },
					{
						code: 'fm',
						value: 'micronesia',
						label: 'Micronesia',
						continent: 'Oceania',
					},
					{ code: 'md', value: 'moldova', label: 'Moldova', continent: 'Europe' },
					{ code: 'mc', value: 'monaco', label: 'Monaco', continent: 'Europe' },
					{ code: 'mn', value: 'mongolia', label: 'Mongolia', continent: 'Asia' },
					{ code: 'me', value: 'montenegro', label: 'Montenegro', continent: 'Europe' },
					{ code: 'ma', value: 'morocco', label: 'Morocco', continent: 'Africa' },
					{ code: 'mz', value: 'mozambique', label: 'Mozambique', continent: 'Africa' },
					{ code: 'mm', value: 'myanmar', label: 'Myanmar', continent: 'Asia' },
					{ code: 'na', value: 'namibia', label: 'Namibia', continent: 'Africa' },
					{ code: 'nr', value: 'nauru', label: 'Nauru', continent: 'Oceania' },
					{ code: 'np', value: 'nepal', label: 'Nepal', continent: 'Asia' },
					{
						code: 'nl',
						value: 'netherlands',
						label: 'Netherlands',
						continent: 'Europe',
					},
					{
						code: 'nz',
						value: 'new-zealand',
						label: 'New Zealand',
						continent: 'Oceania',
					},
					{
						code: 'ni',
						value: 'nicaragua',
						label: 'Nicaragua',
						continent: 'North America',
					},
					{ code: 'ne', value: 'niger', label: 'Niger', continent: 'Africa' },
					{ code: 'ng', value: 'nigeria', label: 'Nigeria', continent: 'Africa' },
					{ code: 'kp', value: 'north-korea', label: 'North Korea', continent: 'Asia' },
					{
						code: 'mk',
						value: 'north-macedonia',
						label: 'North Macedonia',
						continent: 'Europe',
					},
					{ code: 'no', value: 'norway', label: 'Norway', continent: 'Europe' },
					{ code: 'om', value: 'oman', label: 'Oman', continent: 'Asia' },
					{ code: 'pk', value: 'pakistan', label: 'Pakistan', continent: 'Asia' },
					{ code: 'pw', value: 'palau', label: 'Palau', continent: 'Oceania' },
					{ code: 'ps', value: 'palestine', label: 'Palestine', continent: 'Asia' },
					{ code: 'pa', value: 'panama', label: 'Panama', continent: 'North America' },
					{
						code: 'pg',
						value: 'papua-new-guinea',
						label: 'Papua New Guinea',
						continent: 'Oceania',
					},
					{
						code: 'py',
						value: 'paraguay',
						label: 'Paraguay',
						continent: 'South America',
					},
					{ code: 'pe', value: 'peru', label: 'Peru', continent: 'South America' },
					{ code: 'ph', value: 'philippines', label: 'Philippines', continent: 'Asia' },
					{ code: 'pl', value: 'poland', label: 'Poland', continent: 'Europe' },
					{ code: 'pt', value: 'portugal', label: 'Portugal', continent: 'Europe' },
					{ code: 'qa', value: 'qatar', label: 'Qatar', continent: 'Asia' },
					{ code: 'ro', value: 'romania', label: 'Romania', continent: 'Europe' },
					{ code: 'ru', value: 'russia', label: 'Russia', continent: 'Europe' },
					{ code: 'rw', value: 'rwanda', label: 'Rwanda', continent: 'Africa' },
					{ code: 'ws', value: 'samoa', label: 'Samoa', continent: 'Oceania' },
					{ code: 'sm', value: 'san-marino', label: 'San Marino', continent: 'Europe' },
					{
						code: 'sa',
						value: 'saudi-arabia',
						label: 'Saudi Arabia',
						continent: 'Asia',
					},
					{ code: 'sn', value: 'senegal', label: 'Senegal', continent: 'Africa' },
					{ code: 'rs', value: 'serbia', label: 'Serbia', continent: 'Europe' },
					{ code: 'sc', value: 'seychelles', label: 'Seychelles', continent: 'Africa' },
					{
						code: 'sl',
						value: 'sierra-leone',
						label: 'Sierra Leone',
						continent: 'Africa',
					},
					{ code: 'sg', value: 'singapore', label: 'Singapore', continent: 'Asia' },
					{ code: 'sk', value: 'slovakia', label: 'Slovakia', continent: 'Europe' },
					{ code: 'si', value: 'slovenia', label: 'Slovenia', continent: 'Europe' },
					{
						code: 'sb',
						value: 'solomon-islands',
						label: 'Solomon Islands',
						continent: 'Oceania',
					},
					{ code: 'so', value: 'somalia', label: 'Somalia', continent: 'Africa' },
					{
						code: 'za',
						value: 'south-africa',
						label: 'South Africa',
						continent: 'Africa',
					},
					{ code: 'kr', value: 'south-korea', label: 'South Korea', continent: 'Asia' },
					{
						code: 'ss',
						value: 'south-sudan',
						label: 'South Sudan',
						continent: 'Africa',
					},
					{ code: 'es', value: 'spain', label: 'Spain', continent: 'Europe' },
					{ code: 'lk', value: 'sri-lanka', label: 'Sri Lanka', continent: 'Asia' },
					{ code: 'sd', value: 'sudan', label: 'Sudan', continent: 'Africa' },
					{
						code: 'sr',
						value: 'suriname',
						label: 'Suriname',
						continent: 'South America',
					},
					{ code: 'se', value: 'sweden', label: 'Sweden', continent: 'Europe' },
					{
						code: 'ch',
						value: 'switzerland',
						label: 'Switzerland',
						continent: 'Europe',
					},
					{ code: 'sy', value: 'syria', label: 'Syria', continent: 'Asia' },
					{ code: 'tw', value: 'taiwan', label: 'Taiwan', continent: 'Asia' },
					{ code: 'tj', value: 'tajikistan', label: 'Tajikistan', continent: 'Asia' },
					{ code: 'tz', value: 'tanzania', label: 'Tanzania', continent: 'Africa' },
					{ code: 'th', value: 'thailand', label: 'Thailand', continent: 'Asia' },
					{ code: 'tl', value: 'timor-leste', label: 'Timor-Leste', continent: 'Asia' },
					{ code: 'tg', value: 'togo', label: 'Togo', continent: 'Africa' },
					{ code: 'to', value: 'tonga', label: 'Tonga', continent: 'Oceania' },
					{
						code: 'tt',
						value: 'trinidad-and-tobago',
						label: 'Trinidad and Tobago',
						continent: 'North America',
					},
					{ code: 'tn', value: 'tunisia', label: 'Tunisia', continent: 'Africa' },
					{ code: 'tr', value: 'turkey', label: 'Turkey', continent: 'Asia' },
					{
						code: 'tm',
						value: 'turkmenistan',
						label: 'Turkmenistan',
						continent: 'Asia',
					},
					{ code: 'tv', value: 'tuvalu', label: 'Tuvalu', continent: 'Oceania' },
					{ code: 'ug', value: 'uganda', label: 'Uganda', continent: 'Africa' },
					{ code: 'ua', value: 'ukraine', label: 'Ukraine', continent: 'Europe' },
					{
						code: 'ae',
						value: 'united-arab-emirates',
						label: 'United Arab Emirates',
						continent: 'Asia',
					},
					{
						code: 'gb',
						value: 'united-kingdom',
						label: 'United Kingdom',
						continent: 'Europe',
					},
					{
						code: 'us',
						value: 'united-states',
						label: 'United States',
						continent: 'North America',
					},
					{
						code: 'uy',
						value: 'uruguay',
						label: 'Uruguay',
						continent: 'South America',
					},
					{ code: 'uz', value: 'uzbekistan', label: 'Uzbekistan', continent: 'Asia' },
					{ code: 'vu', value: 'vanuatu', label: 'Vanuatu', continent: 'Oceania' },
					{
						code: 'va',
						value: 'vatican-city',
						label: 'Vatican City',
						continent: 'Europe',
					},
					{
						code: 've',
						value: 'venezuela',
						label: 'Venezuela',
						continent: 'South America',
					},
					{ code: 'vn', value: 'vietnam', label: 'Vietnam', continent: 'Asia' },
					{ code: 'ye', value: 'yemen', label: 'Yemen', continent: 'Asia' },
					{ code: 'zm', value: 'zambia', label: 'Zambia', continent: 'Africa' },
					{ code: 'zw', value: 'zimbabwe', label: 'Zimbabwe', continent: 'Africa' },
				],
		},
		template: `
			<hlm-field>
				<label hlmFieldLabel for="countries">Countries</label>
				<hlm-combobox>
					<hlm-combobox-trigger buttonId="countries" class="w-64 justify-between font-normal">
						<hlm-combobox-value placeholder="Select a country" />
					</hlm-combobox-trigger>
					<hlm-combobox-content *hlmComboboxPortal>
						<hlm-combobox-input showTrigger="false" placeholder="Search" showClear />
						<hlm-combobox-empty>No items found.</hlm-combobox-empty>
						<div hlmComboboxList>
							<hlm-combobox-item [value]="country">Afghanistan</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Albania</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Algeria</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Andorra</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Angola</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Argentina</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Armenia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Australia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Austria</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Azerbaijan</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Bahamas</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Bahrain</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Bangladesh</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Barbados</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Belarus</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Belgium</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Belize</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Benin</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Bhutan</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Bolivia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Bosnia and Herzegovina</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Botswana</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Brazil</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Brunei</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Bulgaria</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Burkina Faso</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Burundi</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Cambodia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Cameroon</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Canada</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Cape Verde</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Central African Republic</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Chad</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Chile</hlm-combobox-item>
							<hlm-combobox-item [value]="country">China</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Colombia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Comoros</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Congo</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Costa Rica</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Croatia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Cuba</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Cyprus</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Czech Republic</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Denmark</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Djibouti</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Dominica</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Dominican Republic</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Ecuador</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Egypt</hlm-combobox-item>
							<hlm-combobox-item [value]="country">El Salvador</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Equatorial Guinea</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Eritrea</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Estonia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Ethiopia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Fiji</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Finland</hlm-combobox-item>
							<hlm-combobox-item [value]="country">France</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Gabon</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Gambia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Georgia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Germany</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Ghana</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Greece</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Grenada</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Guatemala</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Guinea</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Guinea-Bissau</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Guyana</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Haiti</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Honduras</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Hungary</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Iceland</hlm-combobox-item>
							<hlm-combobox-item [value]="country">India</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Indonesia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Iran</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Iraq</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Ireland</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Israel</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Italy</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Jamaica</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Japan</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Jordan</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Kazakhstan</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Kenya</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Kuwait</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Kyrgyzstan</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Laos</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Latvia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Lebanon</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Lesotho</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Liberia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Libya</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Liechtenstein</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Lithuania</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Luxembourg</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Madagascar</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Malawi</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Malaysia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Maldives</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Mali</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Malta</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Marshall Islands</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Mauritania</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Mauritius</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Mexico</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Micronesia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Moldova</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Monaco</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Mongolia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Montenegro</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Morocco</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Mozambique</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Myanmar</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Namibia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Nauru</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Nepal</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Netherlands</hlm-combobox-item>
							<hlm-combobox-item [value]="country">New Zealand</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Nicaragua</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Niger</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Nigeria</hlm-combobox-item>
							<hlm-combobox-item [value]="country">North Korea</hlm-combobox-item>
							<hlm-combobox-item [value]="country">North Macedonia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Norway</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Oman</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Pakistan</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Palau</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Palestine</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Panama</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Papua New Guinea</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Paraguay</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Peru</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Philippines</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Poland</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Portugal</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Qatar</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Romania</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Russia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Rwanda</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Samoa</hlm-combobox-item>
							<hlm-combobox-item [value]="country">San Marino</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Saudi Arabia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Senegal</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Serbia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Seychelles</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Sierra Leone</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Singapore</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Slovakia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Slovenia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Solomon Islands</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Somalia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">South Africa</hlm-combobox-item>
							<hlm-combobox-item [value]="country">South Korea</hlm-combobox-item>
							<hlm-combobox-item [value]="country">South Sudan</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Spain</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Sri Lanka</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Sudan</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Suriname</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Sweden</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Switzerland</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Syria</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Taiwan</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Tajikistan</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Tanzania</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Thailand</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Timor-Leste</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Togo</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Tonga</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Trinidad and Tobago</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Tunisia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Turkey</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Turkmenistan</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Tuvalu</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Uganda</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Ukraine</hlm-combobox-item>
							<hlm-combobox-item [value]="country">United Arab Emirates</hlm-combobox-item>
							<hlm-combobox-item [value]="country">United Kingdom</hlm-combobox-item>
							<hlm-combobox-item [value]="country">United States</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Uruguay</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Uzbekistan</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Vanuatu</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Vatican City</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Venezuela</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Vietnam</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Yemen</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Zambia</hlm-combobox-item>
							<hlm-combobox-item [value]="country">Zimbabwe</hlm-combobox-item>
						</div>
					</hlm-combobox-content>
				</hlm-combobox>
			</hlm-field>
		`,
	}),
});

export const PopupCustom = meta.story({
	render: () => ({
		template: `
			<hlm-combobox>
				<hlm-combobox-trigger class="w-64 justify-between font-normal">
					<hlm-combobox-placeholder>
						<ng-icon name="lucideEarth" />
						Select a country
					</hlm-combobox-placeholder>
					<ng-template hlmComboboxValueTemplate let-value>
						<span>{{ value.flag }} {{ value.label }}</span>
					</ng-template>
				</hlm-combobox-trigger>
				<hlm-combobox-content *hlmComboboxPortal>
					<hlm-combobox-input showTrigger="false" placeholder="Search" showClear />
					<hlm-combobox-empty>No items found.</hlm-combobox-empty>
					<div hlmComboboxList>
						<hlm-combobox-item [value]="country">🇦🇫 Afghanistan</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇦🇱 Albania</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇩🇿 Algeria</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇦🇩 Andorra</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇦🇴 Angola</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇦🇷 Argentina</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇦🇲 Armenia</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇦🇺 Australia</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇦🇹 Austria</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇦🇿 Azerbaijan</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇧🇸 Bahamas</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇧🇭 Bahrain</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇧🇩 Bangladesh</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇧🇧 Barbados</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇧🇾 Belarus</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇧🇪 Belgium</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇧🇿 Belize</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇧🇯 Benin</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇧🇹 Bhutan</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇧🇴 Bolivia</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇧🇦 Bosnia and Herzegovina</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇧🇼 Botswana</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇧🇷 Brazil</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇧🇳 Brunei</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇧🇬 Bulgaria</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇧🇫 Burkina Faso</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇧🇮 Burundi</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇰🇭 Cambodia</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇨🇲 Cameroon</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇨🇦 Canada</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇨🇻 Cape Verde</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇨🇫 Central African Republic</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇹🇩 Chad</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇨🇱 Chile</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇨🇳 China</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇨🇴 Colombia</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇰🇲 Comoros</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇨🇬 Congo</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇨🇷 Costa Rica</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇭🇷 Croatia</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇨🇺 Cuba</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇨🇾 Cyprus</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇨🇿 Czech Republic</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇩🇰 Denmark</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇩🇯 Djibouti</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇩🇲 Dominica</hlm-combobox-item>
						<hlm-combobox-item [value]="country">🇩🇴 Dominican Republic</hlm-combobox-item>
					</div>
				</hlm-combobox-content>
			</hlm-combobox>
		`,
	}),
});

// It uses `resource()`, which only a component can: the story draws the example as the component it is in spartan's docs.
interface DirectoryUser {
	id: string;
	name: string;
	username: string;
	email: string;
	title: string;
}

@Component({
	selector: 'spartan-combobox-async-preview',
	imports: [HlmComboboxImports, HlmSpinnerImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	template: `
		<hlm-combobox [(search)]="search" [itemToString]="itemToString">
			<hlm-combobox-input placeholder="Assign reviewer" showClear />
			<hlm-combobox-content *hlmComboboxPortal>
				@if (showStatus()) {
					<hlm-combobox-status>
						@if (users.error(); as error) {
							{{ error }}
						} @else if (users.isLoading()) {
							<hlm-spinner />
							Loading...
						} @else if (search().length === 0) {
							Type to search users.
						} @else {
							No matches for "{{ search() }}".
						}
					</hlm-combobox-status>
				}
				<div hlmComboboxList>
					@if (users.hasValue()) {
						@for (user of users.value(); track user.id) {
							<hlm-combobox-item [value]="user">{{ user.name }}</hlm-combobox-item>
						}
					}
				</div>
			</hlm-combobox-content>
		</hlm-combobox>
	`,
})
class ComboboxAsyncPreview {
	public search = signal('');

	public itemToString = (user: DirectoryUser) => user.name;

	public users = resource({
		defaultValue: [],
		params: () => ({ search: this.search() }),
		loader: async ({ params }) => {
			const search = params.search;

			if (search.length === 0) {
				return [];
			}

			return await this.searchUsers(search, (item, query) => item.toLowerCase().includes(query.toLowerCase()));
		},
	});

	public showStatus = computed(() => this.users.error() || this.users.isLoading() || this.users.value().length === 0);

	async searchUsers(query: string, filter: (item: string, query: string) => boolean): Promise<DirectoryUser[]> {
		// Simulate network delay
		await new Promise((resolve) => {
			setTimeout(resolve, Math.random() * 500 + 100);
		});

		// Simulate occasional network errors (1% chance)
		if (Math.random() < 0.01 || query === 'will_error') {
			throw new Error('Network error.');
		}

		return this._allUsers.filter((user) => {
			return (
				filter(user.name, query) ||
				filter(user.username, query) ||
				filter(user.email, query) ||
				filter(user.title, query)
			);
		});
	}

	private readonly _allUsers: DirectoryUser[] = [
		{
			id: 'leslie-alexander',
			name: 'Leslie Alexander',
			username: 'leslie',
			email: 'leslie.alexander@example.com',
			title: 'Product Manager',
		},
		{
			id: 'kathryn-murphy',
			name: 'Kathryn Murphy',
			username: 'kathryn',
			email: 'kathryn.murphy@example.com',
			title: 'Marketing Lead',
		},
		{
			id: 'courtney-henry',
			name: 'Courtney Henry',
			username: 'courtney',
			email: 'courtney.henry@example.com',
			title: 'Design Systems',
		},
		{
			id: 'michael-foster',
			name: 'Michael Foster',
			username: 'michael',
			email: 'michael.foster@example.com',
			title: 'Engineering Manager',
		},
		{
			id: 'lindsay-walton',
			name: 'Lindsay Walton',
			username: 'lindsay',
			email: 'lindsay.walton@example.com',
			title: 'Product Designer',
		},
		{
			id: 'tom-cook',
			name: 'Tom Cook',
			username: 'tom',
			email: 'tom.cook@example.com',
			title: 'Frontend Engineer',
		},
		{
			id: 'whitney-francis',
			name: 'Whitney Francis',
			username: 'whitney',
			email: 'whitney.francis@example.com',
			title: 'Customer Success',
		},
		{
			id: 'jacob-jones',
			name: 'Jacob Jones',
			username: 'jacob',
			email: 'jacob.jones@example.com',
			title: 'Security Engineer',
		},
		{
			id: 'arlene-mccoy',
			name: 'Arlene McCoy',
			username: 'arlene',
			email: 'arlene.mccoy@example.com',
			title: 'Data Analyst',
		},
		{
			id: 'marvin-mckinney',
			name: 'Marvin McKinney',
			username: 'marvin',
			email: 'marvin.mckinney@example.com',
			title: 'QA Specialist',
		},
		{
			id: 'eleanor-pena',
			name: 'Eleanor Pena',
			username: 'eleanor',
			email: 'eleanor.pena@example.com',
			title: 'Operations',
		},
		{
			id: 'jerome-bell',
			name: 'Jerome Bell',
			username: 'jerome',
			email: 'jerome.bell@example.com',
			title: 'DevOps Engineer',
		},
	];
}

export const AsyncSearchSingle = meta.story({
	name: 'Async search (single)',
	decorators: [moduleMetadata({ imports: [ComboboxAsyncPreview] })],
	render: () => ({
		template: `
			<spartan-combobox-async-preview />
		`,
	}),
});

// It uses `resource()`, which only a component can: the story draws the example as the component it is in spartan's docs.
interface DirectoryUser {
	id: string;
	name: string;
	username: string;
	email: string;
	title: string;
}

@Component({
	selector: 'spartan-combobox-async-multiple-preview',
	imports: [HlmComboboxImports, HlmSpinnerImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	template: `
		<hlm-combobox-multiple [(search)]="search" [itemToString]="itemToString">
			<hlm-combobox-chips class="max-w-xs">
				<ng-template hlmComboboxValues let-values>
					@for (value of values; track $index) {
						<hlm-combobox-chip [value]="value">{{ value.name }}</hlm-combobox-chip>
					}
				</ng-template>

				<input hlmComboboxChipInput />
			</hlm-combobox-chips>
			<hlm-combobox-content *hlmComboboxPortal>
				@if (showStatus()) {
					<hlm-combobox-status>
						@if (users.error(); as error) {
							{{ error }}
						} @else if (users.isLoading()) {
							<hlm-spinner />
							Loading...
						} @else if (search().length === 0) {
							Type to search users.
						} @else {
							No matches for "{{ search() }}".
						}
					</hlm-combobox-status>
				}
				<div hlmComboboxList>
					@if (users.hasValue()) {
						@for (user of users.value(); track user.id) {
							<hlm-combobox-item [value]="user">{{ user.name }}</hlm-combobox-item>
						}
					}
				</div>
			</hlm-combobox-content>
		</hlm-combobox-multiple>
	`,
})
class ComboboxAsyncMultiplePreview {
	public search = signal('');

	public itemToString = (user: DirectoryUser) => user.name;

	public users = resource({
		defaultValue: [],
		params: () => ({ search: this.search() }),
		loader: async ({ params }) => {
			const search = params.search;

			if (search.length === 0) {
				return [];
			}

			return await this.searchUsers(search, (item, query) => item.toLowerCase().includes(query.toLowerCase()));
		},
	});

	public showStatus = computed(() => this.users.error() || this.users.isLoading() || this.users.value().length === 0);

	async searchUsers(query: string, filter: (item: string, query: string) => boolean): Promise<DirectoryUser[]> {
		// Simulate network delay
		await new Promise((resolve) => {
			setTimeout(resolve, Math.random() * 500 + 100);
		});

		// Simulate occasional network errors (1% chance)
		if (Math.random() < 0.01 || query === 'will_error') {
			throw new Error('Network error.');
		}

		return this._allUsers.filter((user) => {
			return (
				filter(user.name, query) ||
				filter(user.username, query) ||
				filter(user.email, query) ||
				filter(user.title, query)
			);
		});
	}

	private readonly _allUsers: DirectoryUser[] = [
		{
			id: 'leslie-alexander',
			name: 'Leslie Alexander',
			username: 'leslie',
			email: 'leslie.alexander@example.com',
			title: 'Product Manager',
		},
		{
			id: 'kathryn-murphy',
			name: 'Kathryn Murphy',
			username: 'kathryn',
			email: 'kathryn.murphy@example.com',
			title: 'Marketing Lead',
		},
		{
			id: 'courtney-henry',
			name: 'Courtney Henry',
			username: 'courtney',
			email: 'courtney.henry@example.com',
			title: 'Design Systems',
		},
		{
			id: 'michael-foster',
			name: 'Michael Foster',
			username: 'michael',
			email: 'michael.foster@example.com',
			title: 'Engineering Manager',
		},
		{
			id: 'lindsay-walton',
			name: 'Lindsay Walton',
			username: 'lindsay',
			email: 'lindsay.walton@example.com',
			title: 'Product Designer',
		},
		{
			id: 'tom-cook',
			name: 'Tom Cook',
			username: 'tom',
			email: 'tom.cook@example.com',
			title: 'Frontend Engineer',
		},
		{
			id: 'whitney-francis',
			name: 'Whitney Francis',
			username: 'whitney',
			email: 'whitney.francis@example.com',
			title: 'Customer Success',
		},
		{
			id: 'jacob-jones',
			name: 'Jacob Jones',
			username: 'jacob',
			email: 'jacob.jones@example.com',
			title: 'Security Engineer',
		},
		{
			id: 'arlene-mccoy',
			name: 'Arlene McCoy',
			username: 'arlene',
			email: 'arlene.mccoy@example.com',
			title: 'Data Analyst',
		},
		{
			id: 'marvin-mckinney',
			name: 'Marvin McKinney',
			username: 'marvin',
			email: 'marvin.mckinney@example.com',
			title: 'QA Specialist',
		},
		{
			id: 'eleanor-pena',
			name: 'Eleanor Pena',
			username: 'eleanor',
			email: 'eleanor.pena@example.com',
			title: 'Operations',
		},
		{
			id: 'jerome-bell',
			name: 'Jerome Bell',
			username: 'jerome',
			email: 'jerome.bell@example.com',
			title: 'DevOps Engineer',
		},
	];
}

export const AsyncSearchMultiple = meta.story({
	name: 'Async search (multiple)',
	decorators: [moduleMetadata({ imports: [ComboboxAsyncMultiplePreview] })],
	render: () => ({
		template: `
			<spartan-combobox-async-multiple-preview />
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-combobox-form-preview',
	imports: [HlmComboboxImports, FormRoot, FormField, HlmButton, HlmFieldImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'w-full max-w-xs' },
	template: `
		<form [formRoot]="form">
			<hlm-field-group>
				<hlm-field>
					<label hlmFieldLabel for="framework">Select a framework</label>
					<hlm-combobox [formField]="form.framework">
						<hlm-combobox-input inputId="framework" placeholder="e.g. Analog" />
						<hlm-combobox-content *hlmComboboxPortal>
							<hlm-combobox-empty>No items found.</hlm-combobox-empty>
							<div hlmComboboxList>
								@for (framework of frameworks; track $index) {
									<hlm-combobox-item [value]="framework">{{ framework }}</hlm-combobox-item>
								}
							</div>
						</hlm-combobox-content>
					</hlm-combobox>
				</hlm-field>
				<hlm-field orientation="horizontal">
					<button type="submit" hlmBtn [disabled]="form().submitting()">Submit</button>
				</hlm-field>
			</hlm-field-group>
		</form>
	`,
})
class ComboboxFormPreview {
	protected readonly _model = signal<{ framework: string | null }>({ framework: null });

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.framework, { message: 'Please select a framework' });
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

	public frameworks = ['Analog', 'Angular', 'Next.js', 'SvelteKit', 'Nuxt.js', 'Remix', 'Astro'];
}

export const FormSingle = meta.story({
	name: 'Form (single)',
	decorators: [moduleMetadata({ imports: [ComboboxFormPreview] })],
	render: () => ({
		template: `
			<spartan-combobox-form-preview />
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-combobox-form-popover-preview',
	imports: [HlmComboboxImports, FormRoot, FormField, HlmButton, HlmFieldImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'w-full max-w-xs' },
	template: `
		<form [formRoot]="form">
			<hlm-field-group>
				<hlm-field>
					<label hlmFieldLabel for="framework">Select a framework</label>
					<hlm-combobox [formField]="form.framework">
						<hlm-combobox-trigger buttonId="countries" class="w-64 justify-between font-normal">
							<hlm-combobox-value placeholder="Select a country" />
						</hlm-combobox-trigger>
						<hlm-combobox-content *hlmComboboxPortal>
							<hlm-combobox-input showTrigger="false" placeholder="Search" showClear />
							<hlm-combobox-empty>No items found.</hlm-combobox-empty>
							<div hlmComboboxList>
								@for (framework of frameworks; track $index) {
									<hlm-combobox-item [value]="framework">{{ framework }}</hlm-combobox-item>
								}
							</div>
						</hlm-combobox-content>
					</hlm-combobox>
				</hlm-field>
				<hlm-field orientation="horizontal">
					<button type="submit" hlmBtn [disabled]="form().submitting()">Submit</button>
				</hlm-field>
			</hlm-field-group>
		</form>
	`,
})
class ComboboxFormPopoverPreview {
	protected readonly _model = signal<{ framework: string | null }>({ framework: null });

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.framework, { message: 'Please select a framework' });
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

	public frameworks = ['Analog', 'Angular', 'Next.js', 'SvelteKit', 'Nuxt.js', 'Remix', 'Astro'];
}

export const FormPopover = meta.story({
	name: 'Form (popover)',
	decorators: [moduleMetadata({ imports: [ComboboxFormPopoverPreview] })],
	render: () => ({
		template: `
			<spartan-combobox-form-popover-preview />
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
@Component({
	selector: 'spartan-combobox-form-multiple-preview',
	imports: [HlmComboboxImports, FormRoot, FormField, HlmButton, HlmFieldImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'w-full max-w-xs' },
	template: `
		<form [formRoot]="form">
			<hlm-field-group>
				<hlm-field>
					<label hlmFieldLabel for="frameworks">Select frameworks</label>
					<hlm-combobox-multiple [formField]="form.framework">
						<hlm-combobox-chips class="max-w-xs">
							<ng-template hlmComboboxValues let-values>
								@for (value of values; track $index) {
									<hlm-combobox-chip [value]="value">{{ value }}</hlm-combobox-chip>
								}
							</ng-template>

							<input hlmComboboxChipInput id="frameworks" />
						</hlm-combobox-chips>
						<hlm-combobox-content *hlmComboboxPortal>
							<hlm-combobox-empty>No items found.</hlm-combobox-empty>
							<div hlmComboboxList>
								@for (framework of frameworks; track $index) {
									<hlm-combobox-item [value]="framework">{{ framework }}</hlm-combobox-item>
								}
							</div>
						</hlm-combobox-content>
					</hlm-combobox-multiple>
				</hlm-field>
				<hlm-field orientation="horizontal">
					<button type="submit" hlmBtn [disabled]="form().submitting()">Submit</button>
				</hlm-field>
			</hlm-field-group>
		</form>
	`,
})
class ComboboxFormMultiplePreview {
	protected readonly _model = signal<{ framework: string[] }>({ framework: ['Analog'] });

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.framework, { message: 'Please select at least one framework' });
			minLength(schemaPath.framework, 1, { message: 'Please select at least one framework' });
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

	public frameworks = ['Analog', 'Angular', 'Next.js', 'SvelteKit', 'Nuxt.js', 'Remix', 'Astro'];
}

export const FormMultiple = meta.story({
	name: 'Form (multiple)',
	decorators: [moduleMetadata({ imports: [ComboboxFormMultiplePreview] })],
	render: () => ({
		template: `
			<spartan-combobox-form-multiple-preview />
		`,
	}),
});

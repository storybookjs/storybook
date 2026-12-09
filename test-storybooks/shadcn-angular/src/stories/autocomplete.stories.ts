import { computed, signal } from '@angular/core';
import { FormField, FormRoot, form, required } from '@angular/forms/signals';
import { HlmAutocomplete, HlmAutocompleteImports } from '@spartan-ng/helm/autocomplete';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Autocomplete input and dropdown selection with filtering options. */
const meta = preview.meta({
	title: 'Components/Autocomplete',
	component: HlmAutocomplete,
	decorators: [
		moduleMetadata({
			imports: [HlmAutocompleteImports, HlmFieldImports, FormRoot, FormField, HlmButton],
		}),
	],
});

export const Demo = meta.story({
	render: () => {
		const search = signal('');
		const filteredOptions = computed(() =>
				_components.filter((component) => component.value.toLowerCase().includes(search().toLowerCase())),
			);
		return {
			props: {
				search,
				filteredOptions,
			},
			template: `
				<hlm-autocomplete [(search)]="search">
					<hlm-autocomplete-input placeholder="Search components" />
					<hlm-autocomplete-content *hlmAutocompletePortal>
						<hlm-autocomplete-empty>No components found.</hlm-autocomplete-empty>
						<div hlmAutocompleteList>
							@for (component of filteredOptions(); track $index) {
								<hlm-autocomplete-item [value]="component.value">
									{{ component.value }}
								</hlm-autocomplete-item>
							}
						</div>
					</hlm-autocomplete-content>
				</hlm-autocomplete>
			`,
		};
	},
});

export const WithClearButton = meta.story({
	render: () => {
		const search = signal('');
		const filteredOptions = computed(() =>
				_options.filter((option) => option.toLowerCase().includes(search().toLowerCase())),
			);
		return {
			props: {
				search,
				filteredOptions,
			},
			template: `
				<hlm-autocomplete [(search)]="search">
					<hlm-autocomplete-input placeholder="Search components" showClear />
					<hlm-autocomplete-content *hlmAutocompletePortal>
						<hlm-autocomplete-empty>No components found.</hlm-autocomplete-empty>
						<div hlmAutocompleteList>
							@for (option of filteredOptions(); track $index) {
								<hlm-autocomplete-item [value]="option">
									{{ option }}
								</hlm-autocomplete-item>
							}
						</div>
					</hlm-autocomplete-content>
				</hlm-autocomplete>
			`,
		};
	},
});

export const Disabled = meta.story({
	render: () => {
		const search = signal('');
		const filteredOptions = computed(() =>
				_options.filter((option) => option.toLowerCase().includes(search().toLowerCase())),
			);
		return {
			props: {
				search,
				filteredOptions,
			},
			template: `
				<hlm-autocomplete [(search)]="search" disabled>
					<hlm-autocomplete-input placeholder="Search components" />
					<hlm-autocomplete-content *hlmAutocompletePortal>
						<hlm-autocomplete-empty>No components found.</hlm-autocomplete-empty>
						<div hlmAutocompleteList>
							@for (option of filteredOptions(); track $index) {
								<hlm-autocomplete-item [value]="option">
									{{ option }}
								</hlm-autocomplete-item>
							}
						</div>
					</hlm-autocomplete-content>
				</hlm-autocomplete>
			`,
		};
	},
});

export const Invalid = meta.story({
	render: () => {
		const search = signal('');
		const filteredOptions = computed(() =>
				_options.filter((option) => option.toLowerCase().includes(search().toLowerCase())),
			);
		return {
			props: {
				search,
				filteredOptions,
			},
			template: `
				<div class="w-full max-w-xs">
					<hlm-field forceInvalid>
						<label hlmFieldLabel>Component</label>
						<hlm-autocomplete [(search)]="search">
							<hlm-autocomplete-input forceInvalid placeholder="Search components" />
							<hlm-autocomplete-content *hlmAutocompletePortal>
								<hlm-autocomplete-empty>No components found.</hlm-autocomplete-empty>
								<div hlmAutocompleteList>
									@for (option of filteredOptions(); track $index) {
										<hlm-autocomplete-item [value]="option">
											{{ option }}
										</hlm-autocomplete-item>
									}
								</div>
							</hlm-autocomplete-content>
						</hlm-autocomplete>
						<hlm-field-error>Please select a component.</hlm-field-error>
					</hlm-field>
				</div>
			`,
		};
	},
});

export const AutoHighlight = meta.story({
	name: 'Auto highlight',
	render: () => {
		const search = signal('');
		const filteredOptions = computed(() =>
				_components.filter((component) => component.value.toLowerCase().includes(search().toLowerCase())),
			);
		return {
			props: {
				search,
				filteredOptions,
			},
			template: `
				<hlm-autocomplete [(search)]="search" autoHighlight>
					<hlm-autocomplete-input placeholder="Search components" />
					<hlm-autocomplete-content *hlmAutocompletePortal>
						<hlm-autocomplete-empty>No components found.</hlm-autocomplete-empty>
						<div hlmAutocompleteList>
							@for (component of filteredOptions(); track $index) {
								<hlm-autocomplete-item [value]="component.value">
									{{ component.value }}
								</hlm-autocomplete-item>
							}
						</div>
					</hlm-autocomplete-content>
				</hlm-autocomplete>
			`,
		};
	},
});

export const WithGroups = meta.story({
	render: () => {
		const search = signal('');
		const filteredTimezones = computed(() => {
				const search = search().toLowerCase();
				return _timezones
					.map((timezoneGroup) => ({
						...timezoneGroup,
						items: timezoneGroup.items.filter((timezone) => timezone.toLowerCase().includes(search)),
					}))
					.filter((timezoneGroup) => timezoneGroup.items.length > 0);
			});
		return {
			props: {
				search,
				filteredTimezones,
			},
			template: `
				<hlm-autocomplete [(search)]="search">
					<hlm-autocomplete-input placeholder="Select a timezone" />
					<hlm-autocomplete-content *hlmAutocompletePortal>
						<hlm-autocomplete-empty>No items found.</hlm-autocomplete-empty>
						<div hlmAutocompleteList>
							@for (timezoneGroup of filteredTimezones(); track $index) {
								<div hlmAutocompleteGroup>
									<div hlmAutocompleteLabel>{{ timezoneGroup.value }}</div>
									@for (timezone of timezoneGroup.items; track $index) {
										<hlm-autocomplete-item [value]="timezone">{{ timezone }}</hlm-autocomplete-item>
									}
								</div>
							}
						</div>
					</hlm-autocomplete-content>
				</hlm-autocomplete>
			`,
		};
	},
});

export const WithGroupAndSeparators = meta.story({
	name: 'With Group and Separators',
	render: () => {
		const search = signal('');
		const filteredTimezones = computed(() => {
				const search = search().toLowerCase();
				return _timezones
					.map((timezoneGroup) => ({
						...timezoneGroup,
						items: timezoneGroup.items.filter((timezone) => timezone.toLowerCase().includes(search)),
					}))
					.filter((timezoneGroup) => timezoneGroup.items.length > 0);
			});
		return {
			props: {
				search,
				filteredTimezones,
			},
			template: `
				<hlm-autocomplete [(search)]="search">
					<hlm-autocomplete-input placeholder="Select a timezone" />
					<hlm-autocomplete-content *hlmAutocompletePortal>
						<hlm-autocomplete-empty>No items found.</hlm-autocomplete-empty>
						<div hlmAutocompleteList>
							@for (timezoneGroup of filteredTimezones(); track $index) {
								<div hlmAutocompleteGroup>
									<div hlmAutocompleteLabel>{{ timezoneGroup.value }}</div>
									@for (timezone of timezoneGroup.items; track $index) {
										<hlm-autocomplete-item [value]="timezone">{{ timezone }}</hlm-autocomplete-item>
									}
									<div hlmAutocompleteSeparator></div>
								</div>
							}
						</div>
					</hlm-autocomplete-content>
				</hlm-autocomplete>
			`,
		};
	},
});

/**
 * Customize the selected value for object values by providing a custom `itemToString` function.
 */
export const ObjectCustomLabel = meta.story({
	name: 'Object (custom label)',
	render: () => {
		const search = signal<string>('');
		const filteredCountries = computed(() =>
				_countries.filter(
					(country) =>
						country.name.toLowerCase().includes(search().toLowerCase()) ||
						`${country.flag} ${country.name}`.toLowerCase().includes(search().toLowerCase()),
				),
			);
		return {
			props: {
				itemToString: (item: Country): string => {
						return `${item.flag} ${item.name}`;
					},
				search,
				filteredCountries,
			},
			template: `
				<hlm-autocomplete [(search)]="search" [itemToString]="itemToString">
					<hlm-autocomplete-input placeholder="Search countries" />
					<hlm-autocomplete-content *hlmAutocompletePortal>
						<hlm-autocomplete-empty>No countries found.</hlm-autocomplete-empty>
						<div hlmAutocompleteList>
							@for (option of filteredCountries(); track $index) {
								<hlm-autocomplete-item [value]="option">{{ option.flag }} {{ option.name }}</hlm-autocomplete-item>
							}
						</div>
					</hlm-autocomplete-content>
				</hlm-autocomplete>
			`,
		};
	},
});

/** Use `itemToString` to resolve the `id` value as the display string `name` . */
export const ObjectIdValue = meta.story({
	name: 'Object (id value)',
	render: () => {
		const search = signal<string>('');
		const filteredOptions = computed(() => {
				return _assignees.filter((assignee) => assignee.name.toLowerCase().includes(search().toLowerCase()));
			});
		return {
			props: {
				itemToString: (assigneeId: string) =>
						this._assignees.find((assignee) => assignee.id === assigneeId)?.name ?? '',
				search,
				filteredOptions,
			},
			template: `
				<div class="w-full max-w-xs">
					<hlm-autocomplete [(search)]="search" [itemToString]="itemToString">
						<hlm-autocomplete-input placeholder="Search reviewers" />
						<hlm-autocomplete-content *hlmAutocompletePortal>
							<hlm-autocomplete-empty>No reviewer found.</hlm-autocomplete-empty>
							<div hlmAutocompleteList>
								@for (option of filteredOptions(); track $index) {
									<hlm-autocomplete-item [value]="option.id">{{ option.name }}</hlm-autocomplete-item>
								}
							</div>
						</hlm-autocomplete-content>
					</hlm-autocomplete>
				</div>
			`,
		};
	},
});

export const FormFreeFormText = meta.story({
	name: 'Form (Free-form text)',
	render: () => {
		const _model = signal<{ tag: string | null }>({ tag: null });
		const form = form(
				_model,
				(schemaPath) => {
					required(schemaPath.tag, { message: 'Please select or create a tag' });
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
		const search = signal('');
		const filteredOptions = computed(() =>
				_tags.filter((tag) => tag.value.toLowerCase().includes(search().toLowerCase())),
			);
		return {
			props: {
				_model,
				form,
				search,
				filteredOptions,
			},
			template: `
				<div class="w-full max-w-xs">
					<form [formRoot]="form">
						<hlm-field-group>
							<hlm-field>
								<label hlmFieldLabel for="tag">Create or select a tag</label>
								<hlm-autocomplete-search [formField]="form.tag" [(search)]="search">
									<hlm-autocomplete-input inputId="tag" placeholder="e.g. feature" />
									<hlm-autocomplete-content *hlmAutocompletePortal>
										<hlm-autocomplete-empty>No tags found.</hlm-autocomplete-empty>
										<div hlmAutocompleteList>
											@for (tag of filteredOptions(); track $index) {
												<hlm-autocomplete-item [value]="tag">
													{{ tag.value }}
												</hlm-autocomplete-item>
											}
										</div>
									</hlm-autocomplete-content>
								</hlm-autocomplete-search>
								<hlm-field-description>Create a new tag if it doesn't exist.</hlm-field-description>
							</hlm-field>
							<hlm-field orientation="horizontal">
								<button type="submit" hlmBtn [disabled]="form().submitting()">Submit</button>
							</hlm-field>
						</hlm-field-group>
					</form>
				</div>
			`,
		};
	},
});

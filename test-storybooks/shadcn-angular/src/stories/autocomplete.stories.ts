import { ChangeDetectionStrategy, Component, computed, resource, signal } from '@angular/core';
import { FormField, FormRoot, form, required } from '@angular/forms/signals';
import { HlmAutocomplete, HlmAutocompleteImports } from '@spartan-ng/helm/autocomplete';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** Autocomplete input and dropdown selection with filtering options. */
const meta = preview.meta({
	title: 'Components/Autocomplete',
	component: HlmAutocomplete,
	decorators: [
		moduleMetadata({ imports: [HlmAutocompleteImports, HlmFieldImports] }),
	],
});

export const Demo = meta.story({
	render: () => {
		const _components = [
			{ id: 'accordion', value: 'Accordion' },
			{ id: 'alert-dialog', value: 'Alert dialog' },
			{ id: 'autocomplete', value: 'Autocomplete' },
			{ id: 'avatar', value: 'Avatar' },
			{ id: 'checkbox', value: 'Checkbox' },
			{ id: 'collapsible', value: 'Collapsible' },
			{ id: 'combobox', value: 'Combobox' },
			{ id: 'command', value: 'Command' },
			{ id: 'context-menu', value: 'Context menu' },
			{ id: 'data-table', value: 'Data table' },
			{ id: 'date-picker', value: 'Date picker' },
			{ id: 'dialog', value: 'Dialog' },
			{ id: 'field', value: 'Field' },
			{ id: 'input', value: 'Input' },
			{ id: 'menubar', value: 'Menubar' },
			{ id: 'navigation-menu', value: 'Navigation menu' },
			{ id: 'popover', value: 'Popover' },
			{ id: 'progress', value: 'Progress' },
			{ id: 'radio', value: 'Radio' },
			{ id: 'scroll-area', value: 'Scroll area' },
			{ id: 'select', value: 'Select' },
			{ id: 'separator', value: 'Separator' },
			{ id: 'skeleton', value: 'Skeleton' },
			{ id: 'slider', value: 'Slider' },
			{ id: 'sonner', value: 'Sonner' },
			{ id: 'spinner', value: 'Spinner' },
			{ id: 'switch', value: 'Switch' },
			{ id: 'table', value: 'Table' },
			{ id: 'tabs', value: 'Tabs' },
			{ id: 'textarea', value: 'Textarea' },
			{ id: 'toggle', value: 'Toggle' },
			{ id: 'toggle-group', value: 'Toggle group' },
			{ id: 'tooltip', value: 'Tooltip' },
		];
		const search = signal('');
		const filteredOptions = computed(() =>
			_components.filter((component) => component.value.toLowerCase().includes(search().toLowerCase())),
		);
		return {
			props: {
				_components,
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
		const _options = [
			'Accordion',
			'Alert dialog',
			'Autocomplete',
			'Avatar',
			'Checkbox',
			'Collapsible',
			'Combobox',
			'Command',
			'Context menu',
			'Data table',
			'Date picker',
			'Dialog',
			'Field',
			'Input',
			'Menubar',
			'Navigation menu',
			'Popover',
			'Progress',
			'Radio',
			'Scroll area',
			'Select',
			'Separator',
			'Skeleton',
			'Slider',
			'Sonner',
			'Spinner',
			'Switch',
			'Table',
			'Tabs',
			'Textarea',
			'Toast',
			'Toggle',
			'Tooltip',
		];
		const search = signal('');
		const filteredOptions = computed(() =>
			_options.filter((option) => option.toLowerCase().includes(search().toLowerCase())),
		);
		return {
			props: {
				_options,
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
		const _options = [
			'Accordion',
			'Alert dialog',
			'Autocomplete',
			'Avatar',
			'Checkbox',
			'Collapsible',
			'Combobox',
			'Command',
			'Context menu',
			'Data table',
			'Date picker',
			'Dialog',
			'Field',
			'Input',
			'Menubar',
			'Navigation menu',
			'Popover',
			'Progress',
			'Radio',
			'Scroll area',
			'Select',
			'Separator',
			'Skeleton',
			'Slider',
			'Sonner',
			'Spinner',
			'Switch',
			'Table',
			'Tabs',
			'Textarea',
			'Toast',
			'Toggle',
			'Tooltip',
		];
		const search = signal('');
		const filteredOptions = computed(() =>
			_options.filter((option) => option.toLowerCase().includes(search().toLowerCase())),
		);
		return {
			props: {
				_options,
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
		const _options = [
			'Accordion',
			'Alert dialog',
			'Autocomplete',
			'Avatar',
			'Checkbox',
			'Collapsible',
			'Combobox',
			'Command',
			'Context menu',
			'Data table',
			'Date picker',
			'Dialog',
			'Field',
			'Input',
			'Menubar',
			'Navigation menu',
			'Popover',
			'Progress',
			'Radio',
			'Scroll area',
			'Select',
			'Separator',
			'Skeleton',
			'Slider',
			'Sonner',
			'Spinner',
			'Switch',
			'Table',
			'Tabs',
			'Textarea',
			'Toast',
			'Toggle',
			'Tooltip',
		];
		const search = signal('');
		const filteredOptions = computed(() =>
			_options.filter((option) => option.toLowerCase().includes(search().toLowerCase())),
		);
		return {
			props: {
				_options,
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
		const _components = [
			{ id: 'accordion', value: 'Accordion' },
			{ id: 'alert-dialog', value: 'Alert dialog' },
			{ id: 'autocomplete', value: 'Autocomplete' },
			{ id: 'avatar', value: 'Avatar' },
			{ id: 'checkbox', value: 'Checkbox' },
			{ id: 'collapsible', value: 'Collapsible' },
			{ id: 'combobox', value: 'Combobox' },
			{ id: 'command', value: 'Command' },
			{ id: 'context-menu', value: 'Context menu' },
			{ id: 'data-table', value: 'Data table' },
			{ id: 'date-picker', value: 'Date picker' },
			{ id: 'dialog', value: 'Dialog' },
			{ id: 'field', value: 'Field' },
			{ id: 'input', value: 'Input' },
			{ id: 'menubar', value: 'Menubar' },
			{ id: 'navigation-menu', value: 'Navigation menu' },
			{ id: 'popover', value: 'Popover' },
			{ id: 'progress', value: 'Progress' },
			{ id: 'radio', value: 'Radio' },
			{ id: 'scroll-area', value: 'Scroll area' },
			{ id: 'select', value: 'Select' },
			{ id: 'separator', value: 'Separator' },
			{ id: 'skeleton', value: 'Skeleton' },
			{ id: 'slider', value: 'Slider' },
			{ id: 'sonner', value: 'Sonner' },
			{ id: 'spinner', value: 'Spinner' },
			{ id: 'switch', value: 'Switch' },
			{ id: 'table', value: 'Table' },
			{ id: 'tabs', value: 'Tabs' },
			{ id: 'textarea', value: 'Textarea' },
			{ id: 'toggle', value: 'Toggle' },
			{ id: 'toggle-group', value: 'Toggle group' },
			{ id: 'tooltip', value: 'Tooltip' },
		];
		const search = signal('');
		const filteredOptions = computed(() =>
			_components.filter((component) => component.value.toLowerCase().includes(search().toLowerCase())),
		);
		return {
			props: {
				_components,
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

export const AutoHighlightSearch = meta.story({
	name: 'Auto highlight (search)',
	render: () => {
		const _tags = [
			{ id: 't1', value: 'feature' },
			{ id: 't2', value: 'fix' },
			{ id: 't3', value: 'bug' },
			{ id: 't4', value: 'docs' },
			{ id: 't5', value: 'internal' },
			{ id: 't6', value: 'mobile' },
			{ id: 'accordion', value: 'Accordion' },
			{ id: 'alert-dialog', value: 'Alert dialog' },
			{ id: 'autocomplete', value: 'Autocomplete' },
			{ id: 'avatar', value: 'Avatar' },
			{ id: 'checkbox', value: 'Checkbox' },
			{ id: 'collapsible', value: 'Collapsible' },
			{ id: 'combobox', value: 'Combobox' },
			{ id: 'command', value: 'Command' },
			{ id: 'context-menu', value: 'Context menu' },
			{ id: 'data-table', value: 'Data table' },
			{ id: 'date-picker', value: 'Date picker' },
			{ id: 'dialog', value: 'Dialog' },
			{ id: 'field', value: 'Field' },
			{ id: 'input', value: 'Input' },
			{ id: 'menubar', value: 'Menubar' },
			{ id: 'navigation-menu', value: 'Navigation menu' },
			{ id: 'popover', value: 'Popover' },
			{ id: 'progress', value: 'Progress' },
			{ id: 'radio', value: 'Radio' },
			{ id: 'scroll-area', value: 'Scroll area' },
			{ id: 'select', value: 'Select' },
			{ id: 'separator', value: 'Separator' },
			{ id: 'skeleton', value: 'Skeleton' },
			{ id: 'slider', value: 'Slider' },
			{ id: 'sonner', value: 'Sonner' },
			{ id: 'spinner', value: 'Spinner' },
			{ id: 'switch', value: 'Switch' },
			{ id: 'table', value: 'Table' },
			{ id: 'tabs', value: 'Tabs' },
			{ id: 'textarea', value: 'Textarea' },
			{ id: 'toggle', value: 'Toggle' },
			{ id: 'toggle-group', value: 'Toggle group' },
			{ id: 'tooltip', value: 'Tooltip' },
		];
		const value = signal<string | null>(null);
		const search = signal('');
		const filteredOptions = computed(() =>
			_tags.filter((option) => option.value.toLowerCase().includes(search().toLowerCase())),
		);
		return {
			props: {
				_tags,
				value,
				search,
				filteredOptions,
			},
			template: `
				<p class="mb-4">
					<span class="font-semibold">Tag:</span>
					{{ value() }}
				</p>

				<hlm-autocomplete-search [(value)]="value" [(search)]="search" autoHighlight>
					<hlm-autocomplete-input placeholder="Search tags" />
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
			`,
		};
	},
});

export const WithGroups = meta.story({
	render: () => {
		const _timezones = [
			{
				value: 'Americas',
				items: [
					'(GMT-5) New York',
					'(GMT-8) Los Angeles',
					'(GMT-6) Chicago',
					'(GMT-5) Toronto',
					'(GMT-8) Vancouver',
					'(GMT-3) São Paulo',
				],
			},
			{
				value: 'Europe',
				items: [
					'(GMT+0) London',
					'(GMT+1) Paris',
					'(GMT+1) Berlin',
					'(GMT+1) Rome',
					'(GMT+1) Madrid',
					'(GMT+1) Amsterdam',
				],
			},
			{
				value: 'Asia/Pacific',
				items: [
					'(GMT+9) Tokyo',
					'(GMT+8) Shanghai',
					'(GMT+8) Singapore',
					'(GMT+4) Dubai',
					'(GMT+11) Sydney',
					'(GMT+9) Seoul',
				],
			},
		];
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
				_timezones,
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
		const _timezones = [
			{
				value: 'Americas',
				items: [
					'(GMT-5) New York',
					'(GMT-8) Los Angeles',
					'(GMT-6) Chicago',
					'(GMT-5) Toronto',
					'(GMT-8) Vancouver',
					'(GMT-3) São Paulo',
				],
			},
			{
				value: 'Europe',
				items: [
					'(GMT+0) London',
					'(GMT+1) Paris',
					'(GMT+1) Berlin',
					'(GMT+1) Rome',
					'(GMT+1) Madrid',
					'(GMT+1) Amsterdam',
				],
			},
			{
				value: 'Asia/Pacific',
				items: [
					'(GMT+9) Tokyo',
					'(GMT+8) Shanghai',
					'(GMT+8) Singapore',
					'(GMT+4) Dubai',
					'(GMT+11) Sydney',
					'(GMT+9) Seoul',
				],
			},
		];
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
				_timezones,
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
		type Country = {
			name: string;
			code: string;
			flag: string;
		};
		const _countries = [
			{ name: 'Argentina', code: 'AR', flag: '🇦🇷' },
			{ name: 'Australia', code: 'AU', flag: '🇦🇺' },
			{ name: 'Belgium', code: 'BE', flag: '🇧🇪' },
			{ name: 'Brazil', code: 'BR', flag: '🇧🇷' },
			{ name: 'Canada', code: 'CA', flag: '🇨🇦' },
			{ name: 'China', code: 'CN', flag: '🇨🇳' },
			{ name: 'France', code: 'FR', flag: '🇫🇷' },
			{ name: 'Germany', code: 'DE', flag: '🇩🇪' },
			{ name: 'India', code: 'IN', flag: '🇮🇳' },
			{ name: 'Italy', code: 'IT', flag: '🇮🇹' },
			{ name: 'Japan', code: 'JP', flag: '🇯🇵' },
			{ name: 'Mexico', code: 'MX', flag: '🇲🇽' },
			{ name: 'Netherlands', code: 'NL', flag: '🇳🇱' },
			{ name: 'Norway', code: 'NO', flag: '🇳🇴' },
			{ name: 'Russia', code: 'RU', flag: '🇷🇺' },
			{ name: 'South Africa', code: 'ZA', flag: '🇿🇦' },
			{ name: 'South Korea', code: 'KR', flag: '🇰🇷' },
			{ name: 'Spain', code: 'ES', flag: '🇪🇸' },
			{ name: 'Sweden', code: 'SE', flag: '🇸🇪' },
			{ name: 'Switzerland', code: 'CH', flag: '🇨🇭' },
			{ name: 'United Kingdom', code: 'GB', flag: '🇬🇧' },
			{ name: 'United States', code: 'US', flag: '🇺🇸' },
		];
		const search = signal<string>('');
		const itemToString = (item: Country): string => {
			return `${item.flag} ${item.name}`;
		};
		const filteredCountries = computed(() =>
			_countries.filter(
				(country) =>
					country.name.toLowerCase().includes(search().toLowerCase()) ||
					`${country.flag} ${country.name}`.toLowerCase().includes(search().toLowerCase()),
			),
		);
		return {
			props: {
				_countries,
				search,
				itemToString,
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
		const _assignees = [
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
		const search = signal<string>('');
		const itemToString = (assigneeId: string) =>
			_assignees.find((assignee) => assignee.id === assigneeId)?.name ?? '';
		const filteredOptions = computed(() => {
			return _assignees.filter((assignee) => assignee.name.toLowerCase().includes(search().toLowerCase()));
		});
		return {
			props: {
				_assignees,
				search,
				itemToString,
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

/**
 * Use `hlm-autocomplete-search` to allow free-form text input along with option selection. The
 * selected option is transformed to string via `itemToString` .
 */
export const FreeFormText = meta.story({
	name: 'Free-form text',
	render: () => {
		const _tags = [
			{ id: 't1', value: 'feature' },
			{ id: 't2', value: 'fix' },
			{ id: 't3', value: 'bug' },
			{ id: 't4', value: 'docs' },
			{ id: 't5', value: 'internal' },
			{ id: 't6', value: 'mobile' },
			{ id: 'accordion', value: 'Accordion' },
			{ id: 'alert-dialog', value: 'Alert dialog' },
			{ id: 'autocomplete', value: 'Autocomplete' },
			{ id: 'avatar', value: 'Avatar' },
			{ id: 'checkbox', value: 'Checkbox' },
			{ id: 'collapsible', value: 'Collapsible' },
			{ id: 'combobox', value: 'Combobox' },
			{ id: 'command', value: 'Command' },
			{ id: 'context-menu', value: 'Context menu' },
			{ id: 'data-table', value: 'Data table' },
			{ id: 'date-picker', value: 'Date picker' },
			{ id: 'dialog', value: 'Dialog' },
			{ id: 'field', value: 'Field' },
			{ id: 'input', value: 'Input' },
			{ id: 'menubar', value: 'Menubar' },
			{ id: 'navigation-menu', value: 'Navigation menu' },
			{ id: 'popover', value: 'Popover' },
			{ id: 'progress', value: 'Progress' },
			{ id: 'radio', value: 'Radio' },
			{ id: 'scroll-area', value: 'Scroll area' },
			{ id: 'select', value: 'Select' },
			{ id: 'separator', value: 'Separator' },
			{ id: 'skeleton', value: 'Skeleton' },
			{ id: 'slider', value: 'Slider' },
			{ id: 'sonner', value: 'Sonner' },
			{ id: 'spinner', value: 'Spinner' },
			{ id: 'switch', value: 'Switch' },
			{ id: 'table', value: 'Table' },
			{ id: 'tabs', value: 'Tabs' },
			{ id: 'textarea', value: 'Textarea' },
			{ id: 'toggle', value: 'Toggle' },
			{ id: 'toggle-group', value: 'Toggle group' },
			{ id: 'tooltip', value: 'Tooltip' },
		];
		const value = signal<string | null>(null);
		const search = signal('');
		const filteredOptions = computed(() =>
			_tags.filter((option) => option.value.toLowerCase().includes(search().toLowerCase())),
		);
		return {
			props: {
				_tags,
				value,
				search,
				filteredOptions,
			},
			template: `
				<p class="mb-4">
					<span class="font-semibold">Tag:</span>
					{{ value() }}
				</p>

				<hlm-autocomplete-search [(value)]="value" [(search)]="search">
					<hlm-autocomplete-input placeholder="Search tags" />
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
			`,
		};
	},
});

// It uses `resource()`, which only a component can: the story draws the example as the component it is in spartan's docs.
interface Movie {
	id: string;
	title: string;
	year: number;
}

@Component({
	selector: 'spartan-autocomplete-async-preview',
	imports: [HlmAutocompleteImports, HlmSpinnerImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	template: `
		<hlm-autocomplete [(search)]="search" [itemToString]="itemToString">
			<hlm-autocomplete-input placeholder="Search movies" />
			<hlm-autocomplete-content *hlmAutocompletePortal>
				<hlm-autocomplete-status class="justify-start">
					@if (options.error(); as error) {
						{{ error }}
					} @else if (options.isLoading()) {
						<hlm-spinner />
						Loading...
					} @else if (search().length === 0) {
						Type to search movies.
					} @else if (options.hasValue() && options.value().length === 0) {
						Movie or year "{{ search() }}" does not exist in the Top 100 IMDb movies
					} @else if (options.hasValue()) {
						{{ options.value().length }} results found
					}
				</hlm-autocomplete-status>

				<div hlmAutocompleteList>
					@if (options.hasValue()) {
						@for (option of options.value(); track $index) {
							<hlm-autocomplete-item [value]="option">
								<div class="flex flex-col gap-1">
									<p>{{ option.title }}</p>
									<p class="text-muted-foreground text-xs">{{ option.year }}</p>
								</div>
							</hlm-autocomplete-item>
						}
					}
				</div>
			</hlm-autocomplete-content>
		</hlm-autocomplete>
	`,
})
class AutocompleteAsyncPreview {
	public readonly search = signal('');

	public itemToString = (item: Movie) => item.title;

	public options = resource({
		defaultValue: [],
		params: () => ({ search: this.search() }),
		loader: async ({ params }) => {
			const search = params.search;

			if (search.length === 0) {
				return [];
			}

			return await this.searchMovies(search.toLowerCase());
		},
	});

	async searchMovies(query: string): Promise<Movie[]> {
		// Simulate network delay
		await new Promise((resolve) => {
			setTimeout(resolve, Math.random() * 500 + 100);
		});

		// Simulate occasional network errors (1% chance)
		if (Math.random() < 0.01 || query === 'will_error') {
			throw new Error('Failed to fetch movies. Please try again.');
		}

		return this._top100Movies.filter(
			(movie) => movie.title.toLowerCase().includes(query) || movie.year.toString().includes(query),
		);
	}

	private readonly _top100Movies: Movie[] = [
		{ id: '1', title: 'The Shawshank Redemption', year: 1994 },
		{ id: '2', title: 'The Godfather', year: 1972 },
		{ id: '3', title: 'The Dark Knight', year: 2008 },
		{ id: '4', title: 'The Godfather Part II', year: 1974 },
		{ id: '5', title: '12 Angry Men', year: 1957 },
		{ id: '6', title: 'The Lord of the Rings: The Return of the King', year: 2003 },
		{ id: '7', title: "Schindler's List", year: 1993 },
		{ id: '8', title: 'Pulp Fiction', year: 1994 },
		{ id: '9', title: 'The Lord of the Rings: The Fellowship of the Ring', year: 2001 },
		{ id: '10', title: 'The Good, the Bad and the Ugly', year: 1966 },
		{ id: '11', title: 'Forrest Gump', year: 1994 },
		{ id: '12', title: 'The Lord of the Rings: The Two Towers', year: 2002 },
		{ id: '13', title: 'Fight Club', year: 1999 },
		{ id: '14', title: 'Inception', year: 2010 },
		{ id: '15', title: 'Star Wars: Episode V – The Empire Strikes Back', year: 1980 },
		{ id: '16', title: 'The Matrix', year: 1999 },
		{ id: '17', title: 'Goodfellas', year: 1990 },
		{ id: '18', title: 'Interstellar', year: 2014 },
		{ id: '19', title: "One Flew Over the Cuckoo's Nest", year: 1975 },
		{ id: '20', title: 'Se7en', year: 1995 },
		{ id: '21', title: "It's a Wonderful Life", year: 1946 },
		{ id: '22', title: 'The Silence of the Lambs', year: 1991 },
		{ id: '23', title: 'Seven Samurai', year: 1954 },
		{ id: '24', title: 'Saving Private Ryan', year: 1998 },
		{ id: '25', title: 'City of God', year: 2002 },
		{ id: '26', title: 'Life Is Beautiful', year: 1997 },
		{ id: '27', title: 'The Green Mile', year: 1999 },
		{ id: '28', title: 'Star Wars: Episode IV – A New Hope', year: 1977 },
		{ id: '29', title: 'Terminator 2: Judgment Day', year: 1991 },
		{ id: '30', title: 'Back to the Future', year: 1985 },
		{ id: '31', title: 'Spirited Away', year: 2001 },
		{ id: '32', title: 'The Pianist', year: 2002 },
		{ id: '33', title: 'Psycho', year: 1960 },
		{ id: '34', title: 'Parasite', year: 2019 },
		{ id: '35', title: 'Gladiator', year: 2000 },
		{ id: '36', title: 'Léon: The Professional', year: 1994 },
		{ id: '37', title: 'American History X', year: 1998 },
		{ id: '38', title: 'The Departed', year: 2006 },
		{ id: '39', title: 'Whiplash', year: 2014 },
		{ id: '40', title: 'The Prestige', year: 2006 },
		{ id: '41', title: 'Grave of the Fireflies', year: 1988 },
		{ id: '42', title: 'The Usual Suspects', year: 1995 },
		{ id: '43', title: 'Casablanca', year: 1942 },
		{ id: '44', title: 'Harakiri', year: 1962 },
		{ id: '45', title: 'The Lion King', year: 1994 },
		{ id: '46', title: 'The Intouchables', year: 2011 },
		{ id: '47', title: 'Modern Times', year: 1936 },
		{ id: '48', title: 'The Lives of Others', year: 2006 },
		{ id: '49', title: 'Once Upon a Time in the West', year: 1968 },
		{ id: '50', title: 'Rear Window', year: 1954 },
		{ id: '51', title: 'Alien', year: 1979 },
		{ id: '52', title: 'City Lights', year: 1931 },
		{ id: '53', title: 'The Shining', year: 1980 },
		{ id: '54', title: 'Cinema Paradiso', year: 1988 },
		{ id: '55', title: 'Avengers: Infinity War', year: 2018 },
		{ id: '56', title: 'Paths of Glory', year: 1957 },
		{ id: '57', title: 'Django Unchained', year: 2012 },
		{ id: '58', title: 'WALL·E', year: 2008 },
		{ id: '59', title: 'Sunset Boulevard', year: 1950 },
		{ id: '60', title: 'The Great Dictator', year: 1940 },
		{ id: '61', title: 'The Dark Knight Rises', year: 2012 },
		{ id: '62', title: 'Princess Mononoke', year: 1997 },
		{ id: '63', title: 'Witness for the Prosecution', year: 1957 },
		{ id: '64', title: 'Oldboy', year: 2003 },
		{ id: '65', title: 'Aliens', year: 1986 },
		{ id: '66', title: 'Once Upon a Time in America', year: 1984 },
		{ id: '67', title: 'Coco', year: 2017 },
		{ id: '68', title: 'Your Name.', year: 2016 },
		{ id: '69', title: 'American Beauty', year: 1999 },
		{ id: '70', title: 'Braveheart', year: 1995 },
		{ id: '71', title: 'Das Boot', year: 1981 },
		{ id: '72', title: '3 Idiots', year: 2009 },
		{ id: '73', title: 'Toy Story', year: 1995 },
		{ id: '74', title: 'Inglourious Basterds', year: 2009 },
		{ id: '75', title: 'High and Low', year: 1963 },
		{ id: '76', title: 'Amadeus', year: 1984 },
		{ id: '77', title: 'Good Will Hunting', year: 1997 },
		{ id: '78', title: 'Star Wars: Episode VI – Return of the Jedi', year: 1983 },
		{ id: '79', title: 'The Hunt', year: 2012 },
		{ id: '80', title: 'Capharnaüm', year: 2018 },
		{ id: '81', title: 'Reservoir Dogs', year: 1992 },
		{ id: '82', title: 'Eternal Sunshine of the Spotless Mind', year: 2004 },
		{ id: '83', title: 'Requiem for a Dream', year: 2000 },
		{ id: '84', title: 'Come and See', year: 1985 },
		{ id: '85', title: 'Ikiru', year: 1952 },
		{ id: '86', title: 'Vertigo', year: 1958 },
		{ id: '87', title: 'Lawrence of Arabia', year: 1962 },
		{ id: '88', title: 'Citizen Kane', year: 1941 },
		{ id: '89', title: 'Memento', year: 2000 },
		{ id: '90', title: 'North by Northwest', year: 1959 },
		{ id: '91', title: 'Star Wars: Episode III – Revenge of the Sith', year: 2005 },
		{ id: '92', title: '2001: A Space Odyssey', year: 1968 },
		{ id: '93', title: 'Amélie', year: 2001 },
		{ id: '94', title: "Singin' in the Rain", year: 1952 },
		{ id: '95', title: 'Apocalypse Now', year: 1979 },
		{ id: '96', title: 'Taxi Driver', year: 1976 },
		{ id: '97', title: 'Downfall', year: 2004 },
		{ id: '98', title: 'The Wolf of Wall Street', year: 2013 },
		{ id: '99', title: 'A Clockwork Orange', year: 1971 },
		{ id: '100', title: 'Double Indemnity', year: 1944 },
	];
}

export const AsyncSearch = meta.story({
	name: 'Async search',
	decorators: [moduleMetadata({ imports: [AutocompleteAsyncPreview] })],
	render: () => ({
		template: `
			<spartan-autocomplete-async-preview />
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
interface SpartanComponent {
	id: string;
	value: string;
}

@Component({
	selector: 'spartan-autocomplete-form-preview',
	imports: [HlmAutocompleteImports, FormRoot, FormField, HlmButton, HlmFieldImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'w-full max-w-xs',
	},
	template: `
		<form [formRoot]="form">
			<hlm-field-group>
				<hlm-field>
					<label hlmFieldLabel for="component">Select a component</label>
					<hlm-autocomplete [formField]="form.component" [(search)]="search">
						<hlm-autocomplete-input inputId="component" placeholder="e.g. Accordion" />
						<hlm-autocomplete-content *hlmAutocompletePortal>
							<hlm-autocomplete-empty>No components found.</hlm-autocomplete-empty>
							<div hlmAutocompleteList>
								@for (component of filteredOptions(); track $index) {
									<hlm-autocomplete-item [value]="component">
										{{ component.value }}
									</hlm-autocomplete-item>
								}
							</div>
						</hlm-autocomplete-content>
					</hlm-autocomplete>
				</hlm-field>
				<hlm-field orientation="horizontal">
					<button type="submit" hlmBtn [disabled]="form().submitting()">Submit</button>
				</hlm-field>
			</hlm-field-group>
		</form>
	`,
})
class AutocompleteFormPreview {
	protected readonly _model = signal<{ component: SpartanComponent | null }>({ component: null });

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.component, { message: 'Please select a component' });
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

	private readonly _components: SpartanComponent[] = [
		{ id: 'accordion', value: 'Accordion' },
		{ id: 'alert-dialog', value: 'Alert dialog' },
		{ id: 'autocomplete', value: 'Autocomplete' },
		{ id: 'avatar', value: 'Avatar' },
		{ id: 'checkbox', value: 'Checkbox' },
		{ id: 'collapsible', value: 'Collapsible' },
		{ id: 'combobox', value: 'Combobox' },
		{ id: 'command', value: 'Command' },
		{ id: 'context-menu', value: 'Context menu' },
		{ id: 'data-table', value: 'Data table' },
		{ id: 'date-picker', value: 'Date picker' },
		{ id: 'dialog', value: 'Dialog' },
		{ id: 'field', value: 'Field' },
		{ id: 'input', value: 'Input' },
		{ id: 'menubar', value: 'Menubar' },
		{ id: 'navigation-menu', value: 'Navigation menu' },
		{ id: 'popover', value: 'Popover' },
		{ id: 'progress', value: 'Progress' },
		{ id: 'radio', value: 'Radio' },
		{ id: 'scroll-area', value: 'Scroll area' },
		{ id: 'select', value: 'Select' },
		{ id: 'separator', value: 'Separator' },
		{ id: 'skeleton', value: 'Skeleton' },
		{ id: 'slider', value: 'Slider' },
		{ id: 'sonner', value: 'Sonner' },
		{ id: 'spinner', value: 'Spinner' },
		{ id: 'switch', value: 'Switch' },
		{ id: 'table', value: 'Table' },
		{ id: 'tabs', value: 'Tabs' },
		{ id: 'textarea', value: 'Textarea' },
		{ id: 'toggle', value: 'Toggle' },
		{ id: 'toggle-group', value: 'Toggle group' },
		{ id: 'tooltip', value: 'Tooltip' },
	];

	public readonly search = signal('');

	public readonly filteredOptions = computed(() =>
		this._components.filter((component) => component.value.toLowerCase().includes(this.search().toLowerCase())),
	);
}

export const Form = meta.story({
	decorators: [moduleMetadata({ imports: [AutocompleteFormPreview] })],
	render: () => ({
		template: `
			<spartan-autocomplete-form-preview />
		`,
	}),
});

// Its signal form is made in an injection context, which the props of a story are not in: the story draws the example as the component it is in spartan's docs.
interface Tag {
	id: string;
	value: string;
}

@Component({
	selector: 'spartan-autocomplete-search-form-preview',
	imports: [HlmAutocompleteImports, FormRoot, FormField, HlmButton, HlmFieldImports],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'w-full max-w-xs',
	},
	template: `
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
	`,
})
class AutocompleteSearchFormPreview {
	protected readonly _model = signal<{ tag: string | null }>({ tag: null });

	public readonly form = form(
		this._model,
		(schemaPath) => {
			required(schemaPath.tag, { message: 'Please select or create a tag' });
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

	private readonly _tags: Tag[] = [
		{ id: 't1', value: 'feature' },
		{ id: 't2', value: 'fix' },
		{ id: 't3', value: 'bug' },
		{ id: 't4', value: 'docs' },
		{ id: 't5', value: 'internal' },
		{ id: 't6', value: 'mobile' },
		{ id: 'accordion', value: 'Accordion' },
		{ id: 'alert-dialog', value: 'Alert dialog' },
		{ id: 'autocomplete', value: 'Autocomplete' },
		{ id: 'avatar', value: 'Avatar' },
		{ id: 'checkbox', value: 'Checkbox' },
		{ id: 'collapsible', value: 'Collapsible' },
		{ id: 'combobox', value: 'Combobox' },
		{ id: 'command', value: 'Command' },
		{ id: 'context-menu', value: 'Context menu' },
		{ id: 'data-table', value: 'Data table' },
		{ id: 'date-picker', value: 'Date picker' },
		{ id: 'dialog', value: 'Dialog' },
		{ id: 'field', value: 'Field' },
		{ id: 'input', value: 'Input' },
		{ id: 'menubar', value: 'Menubar' },
		{ id: 'navigation-menu', value: 'Navigation menu' },
		{ id: 'popover', value: 'Popover' },
		{ id: 'progress', value: 'Progress' },
		{ id: 'radio', value: 'Radio' },
		{ id: 'scroll-area', value: 'Scroll area' },
		{ id: 'select', value: 'Select' },
		{ id: 'separator', value: 'Separator' },
		{ id: 'skeleton', value: 'Skeleton' },
		{ id: 'slider', value: 'Slider' },
		{ id: 'sonner', value: 'Sonner' },
		{ id: 'spinner', value: 'Spinner' },
		{ id: 'switch', value: 'Switch' },
		{ id: 'table', value: 'Table' },
		{ id: 'tabs', value: 'Tabs' },
		{ id: 'textarea', value: 'Textarea' },
		{ id: 'toggle', value: 'Toggle' },
		{ id: 'toggle-group', value: 'Toggle group' },
		{ id: 'tooltip', value: 'Tooltip' },
	];

	public readonly search = signal('');

	public readonly filteredOptions = computed(() =>
		this._tags.filter((tag) => tag.value.toLowerCase().includes(this.search().toLowerCase())),
	);
}

export const FormFreeFormText = meta.story({
	name: 'Form (Free-form text)',
	decorators: [moduleMetadata({ imports: [AutocompleteSearchFormPreview] })],
	render: () => ({
		template: `
			<spartan-autocomplete-search-form-preview />
		`,
	}),
});

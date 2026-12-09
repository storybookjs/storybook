import { signal } from '@angular/core';
import { FormField, FormRoot, form, minLength, required } from '@angular/forms/signals';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDatePicker, HlmDatePickerImports } from '@spartan-ng/helm/date-picker';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { moduleMetadata } from '@storybook/angular-vite';
import { DateTime } from 'luxon';

import preview from '../../.storybook/preview';

/**
 * A date picker component.
 *
 * The Date Picker component is built with the [Popover](undefined) and the [Calendar](undefined)
 * components.
 */
const meta = preview.meta({
	title: 'Components/Date Picker',
	component: HlmDatePicker,
	decorators: [
		moduleMetadata({
			imports: [
				HlmDatePickerImports,
				HlmFieldImports,
				HlmInputImports,
				FormRoot,
				FormField,
				HlmButtonImports,
			],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		props: {
			minDate: new Date(2023, 0, 1),
			maxDate: new Date(2030, 11, 31),
		},
		template: `
			<hlm-field>
				<label hlmFieldLabel>Date of birth</label>
				<hlm-date-picker [minDate]="minDate" [maxDate]="maxDate">
					<hlm-date-picker-trigger buttonId="date">Pick a date</hlm-date-picker-trigger>
				</hlm-date-picker>
			</hlm-field>
		`,
	}),
});

/**
 * Use `provideHlmDatePickerConfig` to provide custom configs for the date picker component
 * throughout the application.
 *
 * - `autoCloseOnSelect: boolean;` if `true` , the date picker will close when a date is selected.
 * - `formatDate: (date: T) => string;` defines the default format how the date should be displayed
 *   in the UI.
 * - `transformDate: (date: T) => T;` defines the default format how the date should be transformed
 *   before saving to model/form.
 */
export const CustomConfigs = meta.story({
	render: () => ({
		props: {
			minDate: new Date(2023, 0, 1),
			maxDate: new Date(2030, 11, 31),
		},
		template: `
			<hlm-field>
				<label hlmFieldLabel for="date-custom-config">Date Picker with Config</label>
				<hlm-date-picker [minDate]="minDate" [maxDate]="maxDate">
					<hlm-date-picker-trigger buttonId="date-custom-config">Pick a date</hlm-date-picker-trigger>
				</hlm-date-picker>
			</hlm-field>
		`,
	}),
});

/**
 * Use `hlm-date-picker-multi` for multiple date selection. Limit the selectable dates using
 * `minSelection` and `maxSelection` inputs.
 */
export const MultipleSelection = meta.story({
	render: () => ({
		props: {
			minDate: new Date(2023, 0, 1),
			maxDate: new Date(2030, 11, 31),
		},
		template: `
			<hlm-field>
				<label hlmFieldLabel for="date-multi">Date Picker Multiple</label>
				<hlm-date-picker-multi
					[minDate]="minDate"
					[maxDate]="maxDate"
					[autoCloseOnMaxSelection]="true"
					[minSelection]="2"
					[maxSelection]="6"
				>
					<hlm-date-picker-trigger buttonId="date-multi">Pick dates</hlm-date-picker-trigger>
				</hlm-date-picker-multi>
			</hlm-field>
		`,
	}),
});

/**
 * Use `hlm-date-range-picker` for range date selection. Set the range by using `startDate` and
 * `endDate` inputs. Use `numberOfMonths` to display multiple months side by side, or set it
 * globally with `provideHlmDateRangePickerConfig` .
 */
export const RangePicker = meta.story({
	render: () => ({
		props: {
			minDate: new Date(2023, 0, 1),
			maxDate: new Date(2030, 11, 31),
		},
		template: `
			<hlm-field>
				<label hlmFieldLabel for="date-range-picker">Date Picker Range</label>
				<hlm-date-range-picker
					[minDate]="minDate"
					[maxDate]="maxDate"
					[numberOfMonths]="2"
					[autoCloseOnEndSelection]="true"
				>
					<hlm-date-picker-trigger buttonId="date-range-picker">Enter a date range</hlm-date-picker-trigger>
				</hlm-date-range-picker>
			</hlm-field>
		`,
	}),
});

/** Use `formatDate` input to override the global date format for the date picker component. */
export const FormatDate = meta.story({
	render: () => ({
		props: {
			minDate: new Date(2023, 0, 1),
			maxDate: new Date(2030, 11, 31),
			formatDate: (date: Date) => DateTime.fromJSDate(date).toFormat('MMMM dd, yyyy'),
		},
		template: `
			<hlm-field>
				<label hlmFieldLabel for="date-format">Date Picker with Custom Format</label>
				<hlm-date-picker [minDate]="minDate" [maxDate]="maxDate" [formatDate]="formatDate">
					<hlm-date-picker-trigger buttonId="date-format">Pick a date</hlm-date-picker-trigger>
				</hlm-date-picker>
			</hlm-field>
		`,
	}),
});

/**
 * Use `hlm-date-picker-input` instead of `hlm-date-picker-trigger` to let users type a date
 * directly. Provide a `parseDate` input (or set it globally via `provideHlmDatePickerConfig` ) to
 * control how typed strings are parsed into dates - typically pair it with a matching `formatDate`
 * .
 */
export const InputPicker = meta.story({
	render: () => ({
		props: {
			maxDate: new Date(),
			formatDate: (date: Date): string => DateTime.fromJSDate(date).toFormat('dd MMM yyyy'),
			formatInputDate: (date: Date): string => DateTime.fromJSDate(date).toFormat('dd.MM.yyyy'),
			parseDate: (value: string): Date | null => {
					const dt = DateTime.fromFormat(value, 'dd.MM.yyyy');
					return dt.isValid ? dt.toJSDate() : null;
				},
			defaultFocusedDate: DateTime.now().minus({ years: 18 }).toJSDate(),
		},
		template: `
			<hlm-field>
				<label hlmFieldLabel for="date-input">Date of birth</label>
				<hlm-date-picker
					captionLayout="dropdown"
					[maxDate]="maxDate"
					[defaultFocusedDate]="defaultFocusedDate"
					[formatDate]="formatDate"
				>
					<hlm-date-picker-input
						inputId="date-input"
						placeholder="dd.MM.yyyy"
						[parseDate]="parseDate"
						[formatInputDate]="formatInputDate"
					/>
				</hlm-date-picker>
			</hlm-field>
		`,
	}),
});

export const DateAndTimePicker = meta.story({
	name: 'Date and Time picker',
	render: () => ({
		props: {
			minDate: new Date(2023, 0, 1),
			maxDate: new Date(2030, 11, 31),
		},
		template: `
			<div class="w-full max-w-xs">
				<hlm-field-group class="mx-auto max-w-xs flex-row">
					<hlm-field>
						<label hlmFieldLabel for="date-picker">Date</label>
						<hlm-date-picker [minDate]="minDate" [maxDate]="maxDate">
							<hlm-date-picker-trigger buttonId="date-picker">Select date</hlm-date-picker-trigger>
						</hlm-date-picker>
					</hlm-field>

					<hlm-field>
						<label hlmFieldLabel for="time-picker">Time</label>
						<input
							hlmInput
							id="time-picker"
							type="time"
							step="1"
							[defaultValue]="'10:30:00'"
							class="bg-background appearance-none [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-calendar-picker-indicator]:appearance-none"
						/>
					</hlm-field>
				</hlm-field-group>
			</div>
		`,
	}),
});

export const MonthYearPicker = meta.story({
	render: () => ({
		props: {
			minDate: new Date(2023, 0, 1),
			maxDate: new Date(2030, 11, 31),
		},
		template: `
			<hlm-field>
				<label hlmFieldLabel>Month Year Picker</label>
				<hlm-month-year-picker [minDate]="minDate" [maxDate]="maxDate" autoCloseOnSelect>
					<hlm-date-picker-trigger>Pick a year and month</hlm-date-picker-trigger>
				</hlm-month-year-picker>
			</hlm-field>
		`,
	}),
});

/** Sync the date to a form by adding `formControlName` to `hlm-date-picker` . */
export const Form = meta.story({
	render: () => {
		const _model = signal<{ birthday: Date | null }>({ birthday: null });
		const form = form(
				_model,
				(schemaPath) => {
					required(schemaPath.birthday, { message: 'Please select a date' });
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
				minDate: new Date(2023, 0, 1),
				maxDate: new Date(2030, 11, 31),
				_model,
				form,
			},
			template: `
				<div class="w-full max-w-xs">
					<form [formRoot]="form">
						<hlm-field-group>
							<hlm-field>
								<label for="date-birthday" hlmFieldLabel>Date of birth</label>
								<hlm-date-picker
									[minDate]="minDate"
									[maxDate]="maxDate"
									captionLayout="dropdown"
									[formField]="form.birthday"
									[autoCloseOnSelect]="true"
								>
									<hlm-date-picker-trigger buttonId="date-birthday">Pick a date</hlm-date-picker-trigger>
								</hlm-date-picker>
								<hlm-field-description>Your date of birth is used to calculate your age.</hlm-field-description>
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

/**
 * Combine `formControlName` with `hlm-date-picker-input` to let users type a date or pick one from
 * the calendar while syncing the value to a reactive form.
 */
export const FormWithInputPicker = meta.story({
	name: 'Form with Input Picker',
	render: () => {
		const _model = signal<{ birthday: Date | null }>({ birthday: null });
		const form = form(
				_model,
				(schemaPath) => {
					required(schemaPath.birthday, { message: 'Please select a date' });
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
		const defaultFocusedDate = DateTime.now().minus({ years: 18 }).toJSDate();
		return {
			props: {
				maxDate: new Date(),
				formatDate: (date: Date): string => DateTime.fromJSDate(date).toFormat('dd.MM.yyyy'),
				parseDate: (value: string): Date | null => {
						const dt = DateTime.fromFormat(value, 'dd.MM.yyyy');
						return dt.isValid ? dt.toJSDate() : null;
					},
				_model,
				form,
				defaultFocusedDate,
			},
			template: `
				<div class="w-full max-w-xs">
					<form [formRoot]="form">
						<hlm-field-group>
							<hlm-field>
								<label for="date-birthday-input" hlmFieldLabel>Date of birth</label>
								<hlm-date-picker
									captionLayout="dropdown"
									[formField]="form.birthday"
									[maxDate]="maxDate"
									[defaultFocusedDate]="defaultFocusedDate"
									[formatDate]="formatDate"
								>
									<hlm-date-picker-input
										inputId="date-birthday-input"
										placeholder="dd.MM.yyyy"
										showClear
										[parseDate]="parseDate"
									/>
								</hlm-date-picker>
								<hlm-field-description>Type a date (dd.MM.yyyy) or pick one from the calendar.</hlm-field-description>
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

/** Sync the dates to a form by adding `formControlName` to `hlm-date-picker-multi` . */
export const FormMultipleSelection = meta.story({
	render: () => {
		const _model = signal<{ availableDates: Date[] }>({ availableDates: [] });
		const form = form(
				_model,
				(schemaPath) => {
					required(schemaPath.availableDates, { message: 'Please select a date' });
					minLength(schemaPath.availableDates, 1, { message: 'Select at least one date' });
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
				minDate: new Date(2023, 0, 1),
				maxDate: new Date(2030, 11, 31),
				_model,
				form,
			},
			template: `
				<div class="w-full max-w-xs">
					<form [formRoot]="form">
						<hlm-field-group>
							<hlm-field>
								<label hlmFieldLabel for="date-available-dates">Available dates</label>
								<hlm-date-picker-multi
									[minDate]="minDate"
									[maxDate]="maxDate"
									[formField]="form.availableDates"
									[autoCloseOnMaxSelection]="true"
									[minSelection]="2"
									[maxSelection]="4"
								>
									<hlm-date-picker-trigger buttonId="date-available-dates">Pick dates</hlm-date-picker-trigger>
								</hlm-date-picker-multi>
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

/** Sync the dates to a form by adding `formControlName` to `hlm-date-range-picker` . */
export const FormRangePicker = meta.story({
	render: () => {
		const _model = signal<{ range: [Date, Date] | null }>({ range: null });
		const form = form(
				_model,
				(schemaPath) => {
					required(schemaPath.range, { message: 'Please select a date' });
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
				minDate: new Date(2023, 0, 1),
				maxDate: new Date(2030, 11, 31),
				_model,
				form,
			},
			template: `
				<div class="w-full max-w-xs">
					<form [formRoot]="form">
						<hlm-field-group>
							<hlm-field>
								<label hlmFieldLabel for="date-range-form">Enter a date range</label>
								<hlm-date-range-picker
									[minDate]="minDate"
									[maxDate]="maxDate"
									[formField]="form.range"
									[autoCloseOnEndSelection]="true"
								>
									<hlm-date-picker-trigger buttonId="date-range-form">Pick date range</hlm-date-picker-trigger>
								</hlm-date-range-picker>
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

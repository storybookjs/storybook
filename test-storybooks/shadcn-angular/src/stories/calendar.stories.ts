import { signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HlmCalendar, HlmCalendarImports } from '@spartan-ng/helm/calendar';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { moduleMetadata } from '@storybook/angular-vite';

import preview from '../../.storybook/preview';

/** A date field component that allows users to enter and edit date. */
const meta = preview.meta({
	title: 'Components/Calendar',
	component: HlmCalendar,
	decorators: [
		moduleMetadata({
			imports: [HlmCalendar, HlmCardImports, HlmCalendarImports, HlmSelectImports, FormsModule],
		}),
	],
});

export const Demo = meta.story({
	render: () => ({
		props: {
			selectedDate: new Date(),
			minDate: new Date(new Date().setMonth(new Date().getMonth() - 2)),
			maxDate: new Date(new Date().setMonth(new Date().getMonth() + 2)),
		},
		template: `
			<div class="p-0 w-fit mx-auto">
				<div hlmCardContent class="p-0">
					<hlm-calendar [(date)]="selectedDate" [min]="minDate" [max]="maxDate" />
				</div>
			</div>
		`,
	}),
});

/**
 * Use `hlm-calendar-multi` for multiple date selection. Limit the selectable dates using
 * `minSelection` and `maxSelection` inputs.
 */
export const MultipleSelection = meta.story({
	render: () => ({
		props: {
			selectedDates: [new Date()],
			minDate: new Date(2023, 0, 1),
			maxDate: new Date(2030, 11, 31),
		},
		template: `
			<div class="p-0 w-fit mx-auto">
				<div hlmCardContent class="p-0">
					<hlm-calendar-multi
						[(date)]="selectedDates"
						[min]="minDate"
						[max]="maxDate"
						[minSelection]="2"
						[maxSelection]="6"
					/>
				</div>
			</div>
		`,
	}),
});

/**
 * Use `hlm-calendar-range` for range date selection. Set the range by using `startDate` and
 * `endDate` inputs. Use `numberOfMonths` to display multiple months, which are stacked vertically
 * on small screens.
 */
export const RangeSelection = meta.story({
	render: () => {
		const start = new Date();
		const end = new Date(start.getTime() + 5 * 24 * 60 * 60 * 1000);
		const minDate = new Date(2023, 0, 1);
		const maxDate = new Date(2030, 11, 31);
		return {
			props: {
				start,
				end,
				minDate,
				maxDate,
			},
			template: `
				<div class="p-0 w-fit mx-auto">
					<div hlmCardContent class="p-0">
						<hlm-calendar-range
							[(startDate)]="start"
							[(endDate)]="end"
							[min]="minDate"
							[max]="maxDate"
							[numberOfMonths]="2"
						/>
					</div>
				</div>
			`,
		};
	},
});

/**
 * Caption layouts with a year dropdown use the `years` function from the calendar's i18n
 * configuration. By default, the dropdown includes an inclusive range from 100 years in the past
 * through 10 years in the future. Override `years` with `provideBrnCalendarI18n` if you need a
 * different range.
 *
 * See the [Internationalization](/components/calendar#i18n) section for configuration examples.
 */
export const MonthAndYearSelector = meta.story({
	name: 'Month and Year Selector',
	render: () => {
		const _captionLayout = signal<'dropdown' | 'label' | 'dropdown-months' | 'dropdown-years'>('dropdown');
		const options = [
			{ value: 'dropdown', label: 'Month and Year' },
			{ value: 'dropdown-months', label: 'Only Month' },
			{ value: 'dropdown-years', label: 'Only Year' },
		];
		const itemToString = (value: string) => options.find((option) => option.value === value)?.label || '';
		return {
			props: {
				_captionLayout,
				options,
				itemToString,
			},
			template: `
				<div class="flex flex-col gap-4">
					<div hlmCard class="mx-auto w-fit p-0">
						<div hlmCardContent class="p-0">
							<hlm-calendar [captionLayout]="_captionLayout()" />
						</div>
					</div>

					<hlm-select class="inline-block" [(ngModel)]="_captionLayout" [itemToString]="itemToString">
						<hlm-select-trigger class="w-full">
							<hlm-select-value placeholder="Select an option" />
						</hlm-select-trigger>
						<hlm-select-content *hlmSelectPortal>
							<hlm-select-group>
								<hlm-select-item value="dropdown">Month and Year</hlm-select-item>
								<hlm-select-item value="dropdown-months">Only Month</hlm-select-item>
								<hlm-select-item value="dropdown-years">Only Year</hlm-select-item>
							</hlm-select-group>
						</hlm-select-content>
					</hlm-select>
				</div>
			`,
		};
	},
});

export const MonthAndYear = meta.story({
	name: 'Month and Year',
	render: () => ({
		props: {
			selectedDate: new Date(),
		},
		template: `
			<div class="p-0 w-fit mx-auto">
				<div hlmCardContent class="p-0">
					<hlm-month-year-calendar [(date)]="selectedDate" />
				</div>
			</div>
		`,
	}),
});

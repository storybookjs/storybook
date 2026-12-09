<script module lang="ts">
	import { getLocalTimeZone, today, CalendarDate, type DateValue, isWeekend } from "@internationalized/date";
	import { Calendar } from "$lib/components/ui/calendar/index.js";
	import * as Card from "$lib/components/ui/card/index.js";
	import { RangeCalendar } from "$lib/components/ui/range-calendar/index.js";
	import type { DateRange } from "bits-ui";
	import { Button } from "$lib/components/ui/button/index.js";
	import Clock2Icon from "@lucide/svelte/icons/clock-2";
	import * as Field from "$lib/components/ui/field/index.js";
	import * as InputGroup from "$lib/components/ui/input-group/index.js";
	import RangeCalendarDay from "$lib/components/ui/range-calendar/range-calendar-day.svelte";
	import preview from "../../.storybook/preview";

	/** A calendar component that allows users to select a date or a range of dates. */
	const { Story } = preview.meta({
		title: "Components/Calendar",
		component: Calendar,
	});
</script>

<script lang="ts">
	let value = $state<CalendarDate | undefined>(today(getLocalTimeZone()));

	const start = new CalendarDate(today(getLocalTimeZone()).year, 1, 12);

	let valueRangeCalendar = $state<DateRange | undefined>({
		start,
		end: start.add({ days: 30 }),
	});

	let valuePresets = $state<CalendarDate | undefined>(
		new CalendarDate(today(getLocalTimeZone()).year, 2, 12)
	);
	let placeholder = $state<CalendarDate>(today(getLocalTimeZone()));

	const now = today(getLocalTimeZone());

	let valueDateAndTimePicker = $state<CalendarDate | undefined>(
		new CalendarDate(now.year, now.month, 12)
	);

	const year = today(getLocalTimeZone()).year;

	let valueBookedDates = $state<CalendarDate | undefined>(new CalendarDate(year, 2, 3));

	const bookedDates = Array.from({ length: 15 }, (_, i) => new CalendarDate(year, 2, 12 + i));

	function isBooked(date: DateValue) {
		return bookedDates.some((d) => d.compare(date) === 0);
	}

	const startCustomCellSize = new CalendarDate(today(getLocalTimeZone()).year, 12, 8);

	let valueCustomCellSize = $state<DateRange | undefined>({
		start: startCustomCellSize,
		end: startCustomCellSize.add({ days: 10 }),
	});
</script>

<Story name="Demo" asChild>
	<Calendar type="single" bind:value class="rounded-lg border" captionLayout="dropdown" />
</Story>

<!-- A basic calendar component. We used `class="rounded-lg border"` to style the calendar. -->
<Story name="Basic" asChild>
	<Calendar type="single" class="rounded-lg border" />
</Story>

<!-- Use the [`RangeCalendar`](/docs/components/range-calendar) component to enable range selection. -->
<Story name="Range Calendar" asChild>
	<Card.Root class="mx-auto w-fit p-0">
		<Card.Content class="p-0">
			<RangeCalendar
				bind:value={valueRangeCalendar}
				numberOfMonths={2}
				minValue={new CalendarDate(1900, 1, 1)}
				maxValue={today(getLocalTimeZone())}
			/>
		</Card.Content>
	</Card.Root>
</Story>

<!-- Use `captionLayout="dropdown"` to show month and year dropdowns. -->
<Story name="Month and Year Selector" asChild>
	<Calendar type="single" captionLayout="dropdown" class="rounded-lg border" />
</Story>

<Story name="Presets" asChild>
	<Card.Root class="mx-auto w-fit max-w-[300px]" size="sm">
		<Card.Content>
			<Calendar
				type="single"
				bind:value={valuePresets}
				bind:placeholder
				fixedWeeks
				class="p-0 [--cell-size:--spacing(9.5)]"
			/>
		</Card.Content>
		<Card.Footer class="flex flex-wrap gap-2 border-t">
			<Button
				variant="outline"
				size="sm"
				class="flex-1"
				onclick={() => {
					const newDate = today(getLocalTimeZone()).add({ days: 0 });
					valuePresets = newDate;
					placeholder = newDate;
				}}
			>
				Today
			</Button>
			<Button
				variant="outline"
				size="sm"
				class="flex-1"
				onclick={() => {
					const newDate = today(getLocalTimeZone()).add({ days: 1 });
					valuePresets = newDate;
					placeholder = newDate;
				}}
			>
				Tomorrow
			</Button>
			<Button
				variant="outline"
				size="sm"
				class="flex-1"
				onclick={() => {
					const newDate = today(getLocalTimeZone()).add({ days: 3 });
					valuePresets = newDate;
					placeholder = newDate;
				}}
			>
				In 3 days
			</Button>
			<Button
				variant="outline"
				size="sm"
				class="flex-1"
				onclick={() => {
					const newDate = today(getLocalTimeZone()).add({ days: 7 });
					valuePresets = newDate;
					placeholder = newDate;
				}}
			>
				In a week
			</Button>
			<Button
				variant="outline"
				size="sm"
				class="flex-1"
				onclick={() => {
					const newDate = today(getLocalTimeZone()).add({ days: 14 });
					valuePresets = newDate;
					placeholder = newDate;
				}}
			>
				In 2 weeks
			</Button>
		</Card.Footer>
	</Card.Root>
</Story>

<Story name="Date and Time Picker" asChild>
	<Card.Root size="sm" class="mx-auto w-fit">
		<Card.Content>
			<Calendar type="single" bind:value={valueDateAndTimePicker} class="p-0" />
		</Card.Content>
		<Card.Footer class="border-t bg-card">
			<Field.Group>
				<Field.Field>
					<Field.Label for="time-from">Start Time</Field.Label>
					<InputGroup.Root>
						<InputGroup.Input
							id="time-from"
							type="time"
							step="1"
							value="10:30:00"
							class="appearance-none [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-calendar-picker-indicator]:appearance-none"
						/>
						<InputGroup.Addon>
							<Clock2Icon class="text-muted-foreground" />
						</InputGroup.Addon>
					</InputGroup.Root>
				</Field.Field>
				<Field.Field>
					<Field.Label for="time-to">End Time</Field.Label>
					<InputGroup.Root>
						<InputGroup.Input
							id="time-to"
							type="time"
							step="1"
							value="12:30:00"
							class="appearance-none [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-calendar-picker-indicator]:appearance-none"
						/>
						<InputGroup.Addon>
							<Clock2Icon class="text-muted-foreground" />
						</InputGroup.Addon>
					</InputGroup.Root>
				</Field.Field>
			</Field.Group>
		</Card.Footer>
	</Card.Root>
</Story>

<Story name="Booked dates" asChild>
	<Card.Root class="mx-auto w-fit p-0">
		<Card.Content class="p-0">
			<Calendar type="single" bind:value={valueBookedDates} isDateUnavailable={isBooked} />
		</Card.Content>
	</Card.Root>
</Story>

<Story name="Custom Cell Size" asChild>
	<Card.Root class="mx-auto w-fit p-0">
		<Card.Content class="p-0">
			<RangeCalendar
				bind:value={valueCustomCellSize}
				captionLayout="dropdown"
				monthFormat="long"
				class="[--cell-size:--spacing(10)] md:[--cell-size:--spacing(12)]"
			>
				{#snippet day({ day, outsideMonth })}
					<RangeCalendarDay>
						{day.day}
						{#if !outsideMonth}
							<span>{isWeekend(day, "en-US") ? "$120" : "$100"}</span>
						{/if}
					</RangeCalendarDay>
				{/snippet}
			</RangeCalendar>
		</Card.Content>
	</Card.Root>
</Story>

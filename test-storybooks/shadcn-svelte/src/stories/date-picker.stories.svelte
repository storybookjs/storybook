<script module lang="ts">
	import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
	import { DateFormatter, type DateValue, getLocalTimeZone, CalendarDate, today } from "@internationalized/date";
	import * as Popover from "$lib/components/ui/popover/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import { Calendar } from "$lib/components/ui/calendar/index.js";
	import * as Field from "$lib/components/ui/field/index.js";
	import CalendarIcon from "@lucide/svelte/icons/calendar";
	import { RangeCalendar } from "$lib/components/ui/range-calendar/index.js";
	import type { DateRange } from "bits-ui";
	import { untrack } from "svelte";
	import * as InputGroup from "$lib/components/ui/input-group/index.js";
	import { Input } from "$lib/components/ui/input/index.js";
	import { parseDate } from "chrono-node";
	import preview from "../../.storybook/preview";

	/** A date picker component with range and presets. */
	const { Story } = preview.meta({
		title: "Components/Date Picker",
	});
</script>

<script lang="ts">
	const df = new DateFormatter("en-US", {
		dateStyle: "long",
	});

	let value = $state<DateValue | undefined>();

	const dfBasic = new DateFormatter("en-US", {
		dateStyle: "long",
	});

	let valueBasic = $state<DateValue | undefined>();

	const dfRangePicker = new DateFormatter("en-US", {
		dateStyle: "medium",
	});

	const year = today(getLocalTimeZone()).year;

	let valueRangePicker = $state<DateRange | undefined>({
		start: new CalendarDate(year, 1, 20),
		end: new CalendarDate(year, 1, 20).add({ days: 20 }),
	});

	let open = $state(false);
	let valueDateOfBirth = $state<DateValue | undefined>();

	function formatDate(date: DateValue | undefined) {
		if (!date) return "";

		return date.toDate(getLocalTimeZone()).toLocaleDateString("en-US", {
			day: "2-digit",
			month: "long",
			year: "numeric",
		});
	}

	function isValidDate(date: Date | undefined): date is Date {
		if (!date) return false;
		return !isNaN(date.getTime());
	}

	let openInput = $state(false);
	let valueInput = $state<DateValue | undefined>(new CalendarDate(2025, 6, 1));
	let month = $state<DateValue | undefined>(untrack(() => valueInput));
	let inputValue = $state(untrack(() => formatDate(valueInput)));

	const dfTimePicker = new DateFormatter("en-US", {
		dateStyle: "long",
	});

	let openTimePicker = $state(false);
	let valueTimePicker = $state<DateValue | undefined>();

	function formatDateNaturalLanguagePicker(date: DateValue | undefined) {
		if (!date) return "";

		return date.toDate(getLocalTimeZone()).toLocaleDateString("en-US", {
			day: "2-digit",
			month: "long",
			year: "numeric",
		});
	}

	function toCalendarDate(date: Date) {
		return new CalendarDate(date.getFullYear(), date.getMonth() + 1, date.getDate());
	}

	let openNaturalLanguagePicker = $state(false);
	let inputValueNaturalLanguagePicker = $state("In 2 days");
	let valueNaturalLanguagePicker = $state<DateValue | undefined>(
		untrack(() => {
			const date = parseDate(inputValueNaturalLanguagePicker);
			return date ? toCalendarDate(date) : undefined;
		})
	);
</script>

<Story name="Demo" asChild>
	<Popover.Root>
		<Popover.Trigger>
			{#snippet child({ props })}
				<Button
					{...props}
					variant="outline"
					data-empty={!value}
					class="w-[212px] justify-between text-start font-normal data-[empty=true]:text-muted-foreground"
				>
					{value ? df.format(value.toDate(getLocalTimeZone())) : "Pick a date"}
					<ChevronDownIcon data-icon="inline-end" />
				</Button>
			{/snippet}
		</Popover.Trigger>
		<Popover.Content class="w-auto p-0" align="start">
			<Calendar type="single" bind:value />
		</Popover.Content>
	</Popover.Root>
</Story>

<!-- A basic date picker component. -->
<Story name="Basic" asChild>
	<Field.Field class="mx-auto w-44">
		<Field.Label for="date-picker-simple">Date</Field.Label>
		<Popover.Root>
			<Popover.Trigger id="date-picker-simple">
				{#snippet child({ props })}
					<Button {...props} variant="outline" class="justify-start font-normal">
						{valueBasic ? dfBasic.format(valueBasic.toDate(getLocalTimeZone())) : "Pick a date"}
					</Button>
				{/snippet}
			</Popover.Trigger>
			<Popover.Content class="w-auto p-0" align="start">
				<Calendar type="single" bind:value={valueBasic} />
			</Popover.Content>
		</Popover.Root>
	</Field.Field>
</Story>

<!-- A date picker component for selecting a range of dates. -->
<Story name="Range Picker" asChild>
	<Field.Field class="mx-auto w-60">
		<Field.Label for="date-picker-range">Date Picker Range</Field.Label>
		<Popover.Root>
			<Popover.Trigger id="date-picker-range">
				{#snippet child({ props })}
					<Button {...props} variant="outline" class="justify-start px-2.5 font-normal">
						<CalendarIcon data-icon="inline-start" />
						{#if valueRangePicker?.start}
							{#if valueRangePicker.end}
								{dfRangePicker.format(valueRangePicker.start.toDate(getLocalTimeZone()))} - {dfRangePicker.format(
									valueRangePicker.end.toDate(getLocalTimeZone())
								)}
							{:else}
								{dfRangePicker.format(valueRangePicker.start.toDate(getLocalTimeZone()))}
							{/if}
						{:else}
							<span>Pick a date</span>
						{/if}
					</Button>
				{/snippet}
			</Popover.Trigger>
			<Popover.Content class="w-auto p-0" align="start">
				<RangeCalendar bind:value={valueRangePicker} numberOfMonths={2} />
			</Popover.Content>
		</Popover.Root>
	</Field.Field>
</Story>

<!-- A date picker component for selecting a date of birth. This component includes a dropdown caption layout for date and month selection. -->
<Story name="Date of Birth" asChild>
	<Field.Field class="mx-auto w-44">
		<Field.Label for="date">Date of birth</Field.Label>
		<Popover.Root bind:open>
			<Popover.Trigger id="date">
				{#snippet child({ props })}
					<Button {...props} variant="outline" class="justify-start font-normal">
						{valueDateOfBirth
							? valueDateOfBirth.toDate(getLocalTimeZone()).toLocaleDateString()
							: "Select date"}
					</Button>
				{/snippet}
			</Popover.Trigger>
			<Popover.Content class="w-auto overflow-hidden p-0" align="start">
				<Calendar
					type="single"
					bind:value={valueDateOfBirth}
					captionLayout="dropdown"
					onValueChange={() => {
						open = false;
					}}
				/>
			</Popover.Content>
		</Popover.Root>
	</Field.Field>
</Story>

<!-- A date picker component with an input field for selecting a date. -->
<Story name="Input" asChild>
	<Field.Field class="mx-auto w-48">
		<Field.Label for="date-required">Subscription Date</Field.Label>
		<InputGroup.Root>
			<InputGroup.Input
				id="date-required"
				placeholder="June 01, 2025"
				bind:value={
					() => inputValue,
					(v) => {
						inputValue = v;
						const date = new Date(v);
						if (isValidDate(date)) {
							valueInput = new CalendarDate(
								date.getFullYear(),
								date.getMonth() + 1,
								date.getDate()
							);
							month = valueInput;
						}
					}
				}
				onkeydown={(e) => {
					if (e.key === "ArrowDown") {
						e.preventDefault();
						openInput = true;
					}
				}}
			/>
			<InputGroup.Addon align="inline-end">
				<Popover.Root bind:open={openInput}>
					<Popover.Trigger id="date-picker">
						{#snippet child({ props })}
							<InputGroup.Button {...props} variant="ghost" size="icon-xs" aria-label="Select date">
								<CalendarIcon />
								<span class="sr-only">Select date</span>
							</InputGroup.Button>
						{/snippet}
					</Popover.Trigger>
					<Popover.Content
						class="w-auto overflow-hidden p-0"
						align="end"
						alignOffset={-8}
						sideOffset={10}
					>
						<Calendar
							type="single"
							bind:value={valueInput}
							bind:placeholder={month}
							onValueChange={(v) => {
								inputValue = formatDate(v);
								openInput = false;
							}}
						/>
					</Popover.Content>
				</Popover.Root>
			</InputGroup.Addon>
		</InputGroup.Root>
	</Field.Field>
</Story>

<!-- A date picker component with a time input field for selecting a time. -->
<Story name="Time Picker" asChild>
	<Field.Group class="mx-auto max-w-xs flex-row">
		<Field.Field>
			<Field.Label for="date-picker-optional">Date</Field.Label>
			<Popover.Root bind:open={openTimePicker}>
				<Popover.Trigger id="date-picker-optional">
					{#snippet child({ props })}
						<Button {...props} variant="outline" class="w-32 justify-between font-normal">
							{valueTimePicker
								? dfTimePicker.format(valueTimePicker.toDate(getLocalTimeZone()))
								: "Select date"}
							<ChevronDownIcon data-icon="inline-end" />
						</Button>
					{/snippet}
				</Popover.Trigger>
				<Popover.Content class="w-auto overflow-hidden p-0" align="start">
					<Calendar
						type="single"
						bind:value={valueTimePicker}
						captionLayout="dropdown"
						onValueChange={() => {
							openTimePicker = false;
						}}
					/>
				</Popover.Content>
			</Popover.Root>
		</Field.Field>
		<Field.Field class="w-32">
			<Field.Label for="time-picker-optional">Time</Field.Label>
			<Input
				type="time"
				id="time-picker-optional"
				step="1"
				value="10:30:00"
				class="appearance-none bg-background [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-calendar-picker-indicator]:appearance-none"
			/>
		</Field.Field>
	</Field.Group>
</Story>

<!-- This component uses the `chrono-node` library to parse natural language dates. -->
<Story name="Natural Language Picker" asChild>
	<Field.Field class="mx-auto max-w-xs">
		<Field.Label for="date-optional">Schedule Date</Field.Label>
		<InputGroup.Root>
			<InputGroup.Input
				id="date-optional"
				placeholder="Tomorrow or next week"
				bind:value={
					() => inputValueNaturalLanguagePicker,
					(v) => {
						inputValueNaturalLanguagePicker = v;
						const date = parseDate(v);
						if (date) {
							valueNaturalLanguagePicker = toCalendarDate(date);
						}
					}
				}
				onkeydown={(e) => {
					if (e.key === "ArrowDown") {
						e.preventDefault();
						openNaturalLanguagePicker = true;
					}
				}}
			/>
			<InputGroup.Addon align="inline-end">
				<Popover.Root bind:open={openNaturalLanguagePicker}>
					<Popover.Trigger id="date-picker">
						{#snippet child({ props })}
							<InputGroup.Button {...props} variant="ghost" size="icon-xs" aria-label="Select date">
								<CalendarIcon />
								<span class="sr-only">Select date</span>
							</InputGroup.Button>
						{/snippet}
					</Popover.Trigger>
					<Popover.Content class="w-auto overflow-hidden p-0" align="end" sideOffset={8}>
						<Calendar
							type="single"
							bind:value={valueNaturalLanguagePicker}
							captionLayout="dropdown"
							onValueChange={(v) => {
								inputValueNaturalLanguagePicker = formatDateNaturalLanguagePicker(v);
								openNaturalLanguagePicker = false;
							}}
						/>
					</Popover.Content>
				</Popover.Root>
			</InputGroup.Addon>
		</InputGroup.Root>
		<div class="px-1 text-sm text-muted-foreground">
			Your post will be published on
			<span class="font-medium">{formatDateNaturalLanguagePicker(valueNaturalLanguagePicker)}</span>.
		</div>
	</Field.Field>
</Story>

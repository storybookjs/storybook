<script module lang="ts">
	import { getLocalTimeZone, today } from "@internationalized/date";
	import { RangeCalendar } from "$lib/components/ui/range-calendar/index.js";
	import preview from "../../.storybook/preview";

	/** A calendar component that allows users to select a range of dates. */
	const { Story } = preview.meta({
		title: "Components/Range Calendar",
		component: RangeCalendar,
	});
</script>

<script lang="ts">
	const start = today(getLocalTimeZone());
	const end = start.add({ days: 7 });

	let value = $state({
		start,
		end,
	});
</script>

<Story name="Demo" asChild>
	<RangeCalendar bind:value class="rounded-md border" />
</Story>

<script module lang="ts">
	import * as Select from "$lib/components/ui/select/index.js";
	import * as Field from "$lib/components/ui/field/index.js";
	import preview from "../../.storybook/preview";

	/** Displays a list of options for the user to pick from—triggered by a button. */
	const { Story } = preview.meta({
		title: "Components/Select",
		component: Select.Root,
	});
</script>

<script lang="ts">
	let value = $state("");

	let valueGroups = $state("");

	const timezones = [
		{
			label: "North America",
			options: [
				{ value: "est", label: "Eastern Standard Time" },
				{ value: "cst", label: "Central Standard Time" },
				{ value: "mst", label: "Mountain Standard Time" },
				{ value: "pst", label: "Pacific Standard Time" },
				{ value: "akst", label: "Alaska Standard Time" },
				{ value: "hst", label: "Hawaii Standard Time" },
			],
		},
		{
			label: "Europe & Africa",
			options: [
				{ value: "gmt", label: "Greenwich Mean Time" },
				{ value: "cet", label: "Central European Time" },
				{ value: "eet", label: "Eastern European Time" },
				{ value: "west", label: "Western European Summer Time" },
				{ value: "cat", label: "Central Africa Time" },
				{ value: "eat", label: "East Africa Time" },
			],
		},
		{
			label: "Asia",
			options: [
				{ value: "msk", label: "Moscow Time" },
				{ value: "ist", label: "India Standard Time" },
				{ value: "cst_china", label: "China Standard Time" },
				{ value: "jst", label: "Japan Standard Time" },
				{ value: "kst", label: "Korea Standard Time" },
				{ value: "ist_indonesia", label: "Indonesia Central Standard Time" },
			],
		},
		{
			label: "Australia & Pacific",
			options: [
				{ value: "awst", label: "Australian Western Standard Time" },
				{ value: "acst", label: "Australian Central Standard Time" },
				{ value: "aest", label: "Australian Eastern Standard Time" },
				{ value: "nzst", label: "New Zealand Standard Time" },
				{ value: "fjt", label: "Fiji Time" },
			],
		},
		{
			label: "South America",
			options: [
				{ value: "art", label: "Argentina Time" },
				{ value: "bot", label: "Bolivia Time" },
				{ value: "brt", label: "Brasilia Time" },
				{ value: "clt", label: "Chile Standard Time" },
			],
		},
	];

	const items = timezones.flatMap((group) => group.options);

	let valueDisabled = $state("");

	let valueInvalid = $state("");
</script>

<Story name="Demo" asChild>
	<Select.Root
		type="single"
		name="favoriteFruit"
		items={[
			{ value: "apple", label: "Apple" },
			{ value: "banana", label: "Banana" },
			{ value: "blueberry", label: "Blueberry" },
			{ value: "grapes", label: "Grapes" },
			{ value: "pineapple", label: "Pineapple" },
		]}
		bind:value
	>
		<Select.Trigger class="w-full max-w-48">
			<Select.Value placeholder="Select a fruit" />
		</Select.Trigger>
		<Select.Content>
			<Select.Group>
				<Select.Label>Fruits</Select.Label>
				<Select.Item value="apple" label="Apple">Apple</Select.Item>
				<Select.Item value="banana" label="Banana">Banana</Select.Item>
				<Select.Item value="blueberry" label="Blueberry">Blueberry</Select.Item>
				<Select.Item value="grapes" label="Grapes">Grapes</Select.Item>
				<Select.Item value="pineapple" label="Pineapple">Pineapple</Select.Item>
			</Select.Group>
		</Select.Content>
	</Select.Root>
</Story>

<!-- Use `Select.Group`, `Select.Label`, and `Select.Separator` to organize items. -->
<Story name="Groups" asChild>
	<Select.Root
		type="single"
		items={[
			{ value: "apple", label: "Apple" },
			{ value: "banana", label: "Banana" },
			{ value: "blueberry", label: "Blueberry" },
			{ value: "carrot", label: "Carrot" },
			{ value: "broccoli", label: "Broccoli" },
			{ value: "spinach", label: "Spinach" },
		]}
		bind:value={valueGroups}
	>
		<Select.Trigger class="w-full max-w-48">
			<Select.Value placeholder="Select a fruit" />
		</Select.Trigger>
		<Select.Content>
			<Select.Group>
				<Select.Label>Fruits</Select.Label>
				<Select.Item value="apple" label="Apple">Apple</Select.Item>
				<Select.Item value="banana" label="Banana">Banana</Select.Item>
				<Select.Item value="blueberry" label="Blueberry">Blueberry</Select.Item>
			</Select.Group>
			<Select.Separator />
			<Select.Group>
				<Select.Label>Vegetables</Select.Label>
				<Select.Item value="carrot" label="Carrot">Carrot</Select.Item>
				<Select.Item value="broccoli" label="Broccoli">Broccoli</Select.Item>
				<Select.Item value="spinach" label="Spinach">Spinach</Select.Item>
			</Select.Group>
		</Select.Content>
	</Select.Root>
</Story>

<!-- A select with many items that scrolls. -->
<Story name="Scrollable" asChild>
	<Select.Root type="single" {items}>
		<Select.Trigger class="w-full max-w-64">
			<Select.Value placeholder="Select a timezone" />
		</Select.Trigger>
		<Select.Content>
			{#each timezones as group (group.label)}
				<Select.Group>
					<Select.Label>{group.label}</Select.Label>
					{#each group.options as option (option.value)}
						<Select.Item value={option.value} label={option.label}>{option.label}</Select.Item>
					{/each}
				</Select.Group>
			{/each}
		</Select.Content>
	</Select.Root>
</Story>

<Story name="Disabled" asChild>
	<Select.Root
		type="single"
		items={[
			{ value: "apple", label: "Apple" },
			{ value: "banana", label: "Banana" },
			{ value: "blueberry", label: "Blueberry" },
			{ value: "grapes", label: "Grapes", disabled: true },
			{ value: "pineapple", label: "Pineapple" },
		]}
		bind:value={valueDisabled}
		disabled
	>
		<Select.Trigger class="w-full max-w-48">
			<Select.Value placeholder="Select a fruit" />
		</Select.Trigger>
		<Select.Content>
			<Select.Group>
				<Select.Item value="apple" label="Apple">Apple</Select.Item>
				<Select.Item value="banana" label="Banana">Banana</Select.Item>
				<Select.Item value="blueberry" label="Blueberry">Blueberry</Select.Item>
				<Select.Item value="grapes" label="Grapes" disabled>Grapes</Select.Item>
				<Select.Item value="pineapple" label="Pineapple">Pineapple</Select.Item>
			</Select.Group>
		</Select.Content>
	</Select.Root>
</Story>

<!--
Add the `data-invalid` attribute to the `Field.Field` component and the `aria-invalid` attribute to the `Select.Trigger` component to show an error state.

```svelte showLineNumbers /data-invalid/ /aria-invalid/
<Field.Field data-invalid>
  <Field.Label>Fruit</Field.Label>
  <Select.Trigger aria-invalid>
    <Select.Value />
  </Select.Trigger>
</Field.Field>
```
-->
<Story name="Invalid" asChild>
	<Field.Field data-invalid class="w-full max-w-48">
		<Field.Label>Fruit</Field.Label>
		<Select.Root
			type="single"
			items={[
				{ value: "apple", label: "Apple" },
				{ value: "banana", label: "Banana" },
				{ value: "blueberry", label: "Blueberry" },
			]}
			bind:value={valueInvalid}
		>
			<Select.Trigger aria-invalid>
				<Select.Value placeholder="Select a fruit" />
			</Select.Trigger>
			<Select.Content>
				<Select.Group>
					<Select.Item value="apple" label="Apple">Apple</Select.Item>
					<Select.Item value="banana" label="Banana">Banana</Select.Item>
					<Select.Item value="blueberry" label="Blueberry">Blueberry</Select.Item>
				</Select.Group>
			</Select.Content>
		</Select.Root>
		<Field.Error>Please select a fruit.</Field.Error>
	</Field.Field>
</Story>
